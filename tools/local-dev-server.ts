/**
 * Local preview server for Playwright E2E testing, visual QA, and demo recording.
 * Serves the exact production `dist/client` bundle alongside a stateful in-memory
 * simulation of our Devvit `/api/*` endpoints (pre-seeded with realistic community
 * leaderboard entries so judges/recordings see the full Reddit social loop).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import {
  computeCompositeScore,
  computeStageStars,
  generateDailyTriad,
  getPuzzleNumber,
  getTodayUtcDayKey,
  isValidDayKey,
  verifyDailySubmission,
} from '../src/shared/engine.ts';
import { buildShareCard } from '../src/shared/share.ts';
import type {
  ClaimFlairResponse,
  CommunityDayStats,
  CompleteRequest,
  CompleteResponse,
  DailyRunResult,
  InitResponse,
  LeaderboardEntry,
  ShareCommentRequest,
  ShareCommentResponse,
  StageOutcome,
  UserStreakStats,
} from '../src/shared/types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '../dist/client');
const PORT = Number(process.env.PORT ?? 4173);

const CURRENT_USER = process.env.SOLA_USER ?? 'optic_artisan';
const SUBREDDIT = 'soladaily';

const resultsByDay = new Map<string, Map<string, DailyRunResult>>();
const streakByUser = new Map<string, UserStreakStats>();
const sharedByDay = new Map<string, Map<string, string>>();

function seedDayIfEmpty(dayKey: string) {
  if (resultsByDay.has(dayKey)) return;
  const triad = generateDailyTriad(dayKey);
  const map = new Map<string, DailyRunResult>();

  const peers = [
    { user: 'prism_weaver', extra: [0, 0, 0] as const, sec: [7, 14, 21] as const, streak: 12 },
    { user: 'lumen_craft', extra: [0, 0, 1] as const, sec: [8, 16, 26] as const, streak: 7 },
    { user: 'quartz_fox', extra: [0, 1, 1] as const, sec: [9, 19, 31] as const, streak: 5 },
    { user: 'ceramic_ray', extra: [1, 1, 2] as const, sec: [11, 22, 34] as const, streak: 3 },
  ];

  for (const p of peers) {
    const stages = [0, 1, 2].map((i): StageOutcome => {
      const st = triad.stages[i]!;
      const taps = st.par + p.extra[i]!;
      return {
        stageId: i as 0 | 1 | 2,
        taps,
        par: st.par,
        hints: 0,
        stars: computeStageStars(taps, st.par, 0),
        elapsedSec: p.sec[i]!,
      };
    }) as [StageOutcome, StageOutcome, StageOutcome];

    const totalTaps = stages[0].taps + stages[1].taps + stages[2].taps;
    const totalStars = stages[0].stars + stages[1].stars + stages[2].stars;
    const elapsedSec = stages[0].elapsedSec + stages[1].elapsedSec + stages[2].elapsedSec;
    map.set(p.user, {
      dayKey,
      puzzleNumber: triad.puzzleNumber,
      stages,
      totalTaps,
      totalPar: triad.totalPar,
      totalHints: 0,
      totalStars,
      elapsedSec,
      score: computeCompositeScore(totalTaps, triad.totalPar, 0, elapsedSec),
      completedAt: `${dayKey}T01:15:00Z`,
    });
    if (!streakByUser.has(p.user)) {
      streakByUser.set(p.user, {
        currentStreak: p.streak,
        bestStreak: p.streak + 2,
        totalDaysSolved: p.streak + 5,
        lastSolvedDay: dayKey,
      });
    }
  }

  resultsByDay.set(dayKey, map);
}

function buildBoard(dayKey: string): {
  community: CommunityDayStats;
  leaderboard: LeaderboardEntry[];
  userRank: number | null;
  percentile: number | null;
} {
  seedDayIfEmpty(dayKey);
  const map = resultsByDay.get(dayKey)!;
  const rows = [...map.entries()].sort((a, b) => b[1].score - a[1].score);
  const totalSolvers = rows.length;
  const parMasterCount = rows.filter(([, r]) => r.totalStars === 9).length;
  const sortedTaps = rows.map(([, r]) => r.totalTaps).sort((a, b) => a - b);
  const medianTaps =
    sortedTaps.length > 0 ? sortedTaps[Math.floor(sortedTaps.length / 2)]! : null;

  const leaderboard: LeaderboardEntry[] = rows.slice(0, 10).map(([u, r], idx) => ({
    rank: idx + 1,
    username: u,
    snoovatarUrl: null,
    totalStars: r.totalStars,
    totalTaps: r.totalTaps,
    totalPar: r.totalPar,
    totalHints: r.totalHints,
    elapsedSec: r.elapsedSec,
    streak: streakByUser.get(u)?.currentStreak ?? 1,
    isCurrentUser: u === CURRENT_USER,
  }));

  const userIdx = rows.findIndex(([u]) => u === CURRENT_USER);
  const userRank = userIdx >= 0 ? userIdx + 1 : null;
  const percentile =
    userRank !== null && totalSolvers > 0
      ? Math.max(1, Math.min(100, Math.ceil((userRank / totalSolvers) * 100)))
      : null;

  return {
    community: {
      dayKey,
      puzzleNumber: getPuzzleNumber(dayKey),
      totalSolvers,
      parMasterCount,
      medianTaps,
    },
    leaderboard,
    userRank,
    percentile,
  };
}

const app = new Hono();

app.get('/api/init', (c) => {
  const todayUtc = getTodayUtcDayKey();
  const reqDay = c.req.query('day');
  const dayKey = reqDay && isValidDayKey(reqDay) ? reqDay : todayUtc;
  seedDayIfEmpty(dayKey);

  const savedResult = resultsByDay.get(dayKey)?.get(CURRENT_USER) ?? null;
  const streak = streakByUser.get(CURRENT_USER) ?? {
    currentStreak: 3,
    bestStreak: 6,
    totalDaysSolved: 9,
    lastSolvedDay: null,
  };
  const board = buildBoard(dayKey);

  const resp: InitResponse = {
    username: CURRENT_USER,
    snoovatarUrl: null,
    subredditName: SUBREDDIT,
    postId: 't3_localpreview',
    dayKey,
    todayUtc,
    puzzleNumber: getPuzzleNumber(dayKey),
    savedResult,
    streak,
    community: board.community,
    leaderboard: board.leaderboard,
    userRank: board.userRank,
    percentile: board.percentile,
    isArchive: dayKey !== todayUtc,
  };
  return c.json(resp, 200);
});

app.post('/api/complete', async (c) => {
  const body = await c.req.json<CompleteRequest>();
  if (!body?.dayKey || !isValidDayKey(body.dayKey)) {
    return c.json({ status: 'error', message: 'Invalid dayKey' }, 400);
  }
  if (!verifyDailySubmission(body.dayKey, body.finalRotations)) {
    return c.json(
      { status: 'error', message: 'Solution failed server optical verification' },
      400
    );
  }

  seedDayIfEmpty(body.dayKey);
  const triad = generateDailyTriad(body.dayKey);
  const stages = [0, 1, 2].map((i): StageOutcome => {
    const st = triad.stages[i]!;
    const taps = Math.max(st.par, Math.round(body.stageTaps[i] ?? st.par));
    const hints = Math.max(0, Math.round(body.stageHints[i] ?? 0));
    const elapsedSec = Math.max(1, Math.round(body.stageElapsedSec[i] ?? 1));
    return {
      stageId: i as 0 | 1 | 2,
      taps,
      par: st.par,
      hints,
      stars: computeStageStars(taps, st.par, hints),
      elapsedSec,
    };
  }) as [StageOutcome, StageOutcome, StageOutcome];

  const totalTaps = stages[0].taps + stages[1].taps + stages[2].taps;
  const totalHints = stages[0].hints + stages[1].hints + stages[2].hints;
  const totalStars = stages[0].stars + stages[1].stars + stages[2].stars;
  const elapsedSec = stages[0].elapsedSec + stages[1].elapsedSec + stages[2].elapsedSec;

  const result: DailyRunResult = {
    dayKey: body.dayKey,
    puzzleNumber: triad.puzzleNumber,
    stages,
    totalTaps,
    totalPar: triad.totalPar,
    totalHints,
    totalStars,
    elapsedSec,
    score: computeCompositeScore(totalTaps, triad.totalPar, totalHints, elapsedSec),
    completedAt: new Date().toISOString(),
  };

  resultsByDay.get(body.dayKey)!.set(CURRENT_USER, result);
  const prevStreak = streakByUser.get(CURRENT_USER) ?? {
    currentStreak: 3,
    bestStreak: 6,
    totalDaysSolved: 9,
    lastSolvedDay: null,
  };
  const streak: UserStreakStats = {
    currentStreak: prevStreak.currentStreak + 1,
    bestStreak: Math.max(prevStreak.bestStreak, prevStreak.currentStreak + 1),
    totalDaysSolved: prevStreak.totalDaysSolved + 1,
    lastSolvedDay: body.dayKey,
  };
  streakByUser.set(CURRENT_USER, streak);

  const board = buildBoard(body.dayKey);
  const resp: CompleteResponse = {
    result,
    streak,
    community: board.community,
    leaderboard: board.leaderboard,
    userRank: board.userRank,
    percentile: board.percentile,
    alreadyCompleted: false,
  };
  return c.json(resp, 200);
});

app.post('/api/share-comment', async (c) => {
  const body = await c.req.json<ShareCommentRequest>();
  const dayKey = body?.dayKey ?? getTodayUtcDayKey();
  const saved = resultsByDay.get(dayKey)?.get(CURRENT_USER);
  if (!saved) {
    return c.json({ status: 'error', message: 'No completed run to share' }, 400);
  }
  const board = buildBoard(dayKey);
  const streak = streakByUser.get(CURRENT_USER)?.currentStreak ?? 1;
  const shareText = buildShareCard(saved, {
    streak,
    percentile: board.percentile,
    subredditName: SUBREDDIT,
  });
  const sharedMap = sharedByDay.get(dayKey) ?? new Map<string, string>();
  sharedByDay.set(dayKey, sharedMap);
  const alreadyShared = sharedMap.has(CURRENT_USER);
  const commentId = sharedMap.get(CURRENT_USER) ?? `t1_sola_${Date.now()}`;
  sharedMap.set(CURRENT_USER, commentId);

  const resp: ShareCommentResponse = {
    ok: true,
    alreadyShared,
    commentId,
    commentUrl: `https://www.reddit.com/r/${SUBREDDIT}/comments/localpreview/_/${commentId}`,
    shareText,
    message: alreadyShared ? 'Already posted to comments!' : 'Scorecard posted to thread!',
  };
  return c.json(resp, 200);
});

app.post('/api/claim-flair', (c) => {
  const streak = streakByUser.get(CURRENT_USER)?.currentStreak ?? 4;
  const resp: ClaimFlairResponse = {
    ok: true,
    flairText: `✦ SOLA Prism Master · ${streak}d`,
    message: `Flair updated: ✦ SOLA Prism Master · ${streak}d`,
  };
  return c.json(resp, 200);
});

// Serve built dist/client static files
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

app.get('*', (c) => {
  const reqPath = c.req.path === '/' ? '/splash.html' : c.req.path;
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(clientDir, safePath);
  if (!fullPath.startsWith(clientDir) || !fs.existsSync(fullPath)) {
    return c.text('Not found', 404);
  }
  const ext = path.extname(fullPath);
  const data = fs.readFileSync(fullPath);
  return new Response(data, {
    status: 200,
    headers: { 'Content-Type': MIME[ext] ?? 'application/octet-stream' },
  });
});

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`SOLA local preview listening on http://127.0.0.1:${PORT}`);
});
