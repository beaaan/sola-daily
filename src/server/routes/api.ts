import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import {
  computeCompositeScore,
  computeStageStars,
  generateDailyTriad,
  getPuzzleNumber,
  getTodayUtcDayKey,
  isValidDayKey,
  verifyDailySubmission,
} from '../../shared/engine';
import { buildShareCard } from '../../shared/share';
import type {
  ClaimFlairResponse,
  CompleteRequest,
  CompleteResponse,
  DailyRunResult,
  InitResponse,
  ShareCommentRequest,
  ShareCommentResponse,
  StageOutcome,
} from '../../shared/types';
import {
  getCachedSnoovatar,
  getCommunityDayStats,
  getLeaderboardWithRank,
  getSharedCommentId,
  getUserResult,
  getUserStreak,
  markSharedComment,
  recordDailySubmission,
  saveUserResult,
  updateUserStreak,
} from '../core/storage';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

function resolveDayKey(requestedDay?: string): {
  dayKey: string;
  todayUtc: string;
  isArchive: boolean;
} {
  const todayUtc = getTodayUtcDayKey();
  if (requestedDay && isValidDayKey(requestedDay)) {
    return {
      dayKey: requestedDay,
      todayUtc,
      isArchive: requestedDay !== todayUtc,
    };
  }
  const postData = context.postData as Record<string, unknown> | undefined;
  const postDay =
    typeof postData?.dayKey === 'string' && isValidDayKey(postData.dayKey)
      ? postData.dayKey
      : null;
  const dayKey = postDay ?? todayUtc;
  return {
    dayKey,
    todayUtc,
    isArchive: dayKey !== todayUtc,
  };
}

api.get('/init', async (c) => {
  try {
    const requestedDay = c.req.query('day');
    const { dayKey, todayUtc, isArchive } = resolveDayKey(requestedDay);
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const subredditName = context.subredditName ?? 'soladaily';

    const [snoovatarUrl, savedResult, streak, community, lbData] =
      await Promise.all([
        getCachedSnoovatar(username),
        username !== 'anonymous'
          ? getUserResult(dayKey, username)
          : Promise.resolve(null),
        username !== 'anonymous'
          ? getUserStreak(username)
          : Promise.resolve({
              currentStreak: 0,
              bestStreak: 0,
              totalDaysSolved: 0,
              lastSolvedDay: null,
            }),
        getCommunityDayStats(dayKey),
        getLeaderboardWithRank(dayKey, username, 10),
      ]);

    const response: InitResponse = {
      username,
      snoovatarUrl,
      subredditName,
      postId: context.postId ?? null,
      dayKey,
      todayUtc,
      puzzleNumber: getPuzzleNumber(dayKey),
      savedResult,
      streak,
      community,
      leaderboard: lbData.leaderboard,
      userRank: lbData.userRank,
      percentile: lbData.percentile,
      isArchive,
    };

    return c.json<InitResponse>(response, 200);
  } catch (error) {
    console.error('SOLA /api/init error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Init failed',
      },
      500
    );
  }
});

api.post('/complete', async (c) => {
  try {
    const body = await c.req.json<CompleteRequest>();
    if (!body?.dayKey || !isValidDayKey(body.dayKey)) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Invalid dayKey' },
        400
      );
    }

    // Server-side optical anti-cheat verification
    if (!verifyDailySubmission(body.dayKey, body.finalRotations)) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Submitted optical configuration does not solve all 3 stages',
        },
        400
      );
    }

    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const todayUtc = getTodayUtcDayKey();
    const isArchive = Boolean(body.isArchive) || body.dayKey !== todayUtc;

    // Prevent double-submission on today's official daily leaderboard
    if (username !== 'anonymous') {
      const existing = await getUserResult(body.dayKey, username);
      if (existing) {
        const [streak, community, lbData] = await Promise.all([
          getUserStreak(username),
          getCommunityDayStats(body.dayKey),
          getLeaderboardWithRank(body.dayKey, username, 10),
        ]);
        return c.json<CompleteResponse>(
          {
            result: existing,
            streak,
            community,
            leaderboard: lbData.leaderboard,
            userRank: lbData.userRank,
            percentile: lbData.percentile,
            alreadyCompleted: true,
          },
          200
        );
      }
    }

    const triad = generateDailyTriad(body.dayKey);
    const stages = [0, 1, 2].map((i): StageOutcome => {
      const st = triad.stages[i]!;
      const taps = Math.max(st.par, Math.round(body.stageTaps[i] ?? st.par));
      const hints = Math.max(0, Math.round(body.stageHints[i] ?? 0));
      const elapsedSec = Math.max(1, Math.round(body.stageElapsedSec[i] ?? 1));
      const stars = computeStageStars(taps, st.par, hints);
      return {
        stageId: i as 0 | 1 | 2,
        taps,
        par: st.par,
        hints,
        stars,
        elapsedSec,
      };
    }) as [StageOutcome, StageOutcome, StageOutcome];

    const totalTaps = stages[0].taps + stages[1].taps + stages[2].taps;
    const totalHints = stages[0].hints + stages[1].hints + stages[2].hints;
    const totalStars = stages[0].stars + stages[1].stars + stages[2].stars;
    const elapsedSec =
      stages[0].elapsedSec + stages[1].elapsedSec + stages[2].elapsedSec;
    const score = computeCompositeScore(
      totalTaps,
      triad.totalPar,
      totalHints,
      elapsedSec
    );

    const result: DailyRunResult = {
      dayKey: body.dayKey,
      puzzleNumber: triad.puzzleNumber,
      stages,
      totalTaps,
      totalPar: triad.totalPar,
      totalHints,
      totalStars,
      elapsedSec,
      score,
      completedAt: new Date().toISOString(),
    };

    let streak = {
      currentStreak: 0,
      bestStreak: 0,
      totalDaysSolved: 0,
      lastSolvedDay: null as string | null,
    };

    if (username !== 'anonymous') {
      await recordDailySubmission(body.dayKey, username, result);
      if (!isArchive) {
        streak = await updateUserStreak(username, body.dayKey);
      } else {
        streak = await getUserStreak(username);
      }
    }

    const [community, lbData] = await Promise.all([
      getCommunityDayStats(body.dayKey),
      getLeaderboardWithRank(body.dayKey, username, 10),
    ]);

    return c.json<CompleteResponse>(
      {
        result,
        streak,
        community,
        leaderboard: lbData.leaderboard,
        userRank: lbData.userRank,
        percentile: lbData.percentile,
        alreadyCompleted: false,
      },
      200
    );
  } catch (error) {
    console.error('SOLA /api/complete error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Completion failed',
      },
      500
    );
  }
});

api.get('/leaderboard', async (c) => {
  try {
    const requestedDay = c.req.query('day');
    const { dayKey } = resolveDayKey(requestedDay);
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const [community, lbData] = await Promise.all([
      getCommunityDayStats(dayKey),
      getLeaderboardWithRank(dayKey, username, 10),
    ]);
    return c.json(
      {
        dayKey,
        community,
        leaderboard: lbData.leaderboard,
        userRank: lbData.userRank,
        percentile: lbData.percentile,
      },
      200
    );
  } catch (error) {
    console.error('SOLA /api/leaderboard error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to fetch leaderboard' },
      500
    );
  }
});

api.post('/share-comment', async (c) => {
  try {
    const body = await c.req.json<ShareCommentRequest>();
    const { dayKey } = resolveDayKey(body?.dayKey);
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const postId = context.postId;
    const subredditName = context.subredditName ?? 'soladaily';

    if (username === 'anonymous' || !postId) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Sign in on Reddit to post your scorecard comment',
        },
        400
      );
    }

    const saved = await getUserResult(dayKey, username);
    if (!saved) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Complete today’s puzzle before sharing' },
        400
      );
    }

    const [streak, lbData] = await Promise.all([
      getUserStreak(username),
      getLeaderboardWithRank(dayKey, username, 1),
    ]);

    const shareText = buildShareCard(saved, {
      streak: streak.currentStreak,
      percentile: lbData.percentile,
      subredditName,
    });

    const existingCommentId = await getSharedCommentId(dayKey, username);
    if (existingCommentId) {
      return c.json<ShareCommentResponse>(
        {
          ok: true,
          alreadyShared: true,
          commentId: existingCommentId,
          commentUrl: `https://www.reddit.com/r/${subredditName}/comments/${postId.replace(/^t3_/, '')}/_/${existingCommentId.replace(/^t1_/, '')}`,
          shareText,
          message: 'Already posted to comments!',
        },
        200
      );
    }

    let comment;
    try {
      comment = await reddit.submitComment({
        id: postId,
        text: shareText,
        runAs: 'USER',
      });
    } catch {
      // Fallback to app account posting attributed scorecard if USER scope is restricted
      comment = await reddit.submitComment({
        id: postId,
        text: `**u/${username}** solved today's triad:\n\n${shareText}`,
        runAs: 'APP',
      });
    }

    await markSharedComment(dayKey, username, comment.id);
    await saveUserResult(dayKey, username, { ...saved, sharedToComments: true });

    return c.json<ShareCommentResponse>(
      {
        ok: true,
        alreadyShared: false,
        commentId: comment.id,
        commentUrl: `https://www.reddit.com/r/${subredditName}/comments/${postId.replace(/^t3_/, '')}/_/${comment.id.replace(/^t1_/, '')}`,
        shareText,
        message: 'Scorecard posted to thread!',
      },
      200
    );
  } catch (error) {
    console.error('SOLA /api/share-comment error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          error instanceof Error ? error.message : 'Failed to post comment',
      },
      500
    );
  }
});

api.post('/claim-flair', async (c) => {
  try {
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const subredditName = context.subredditName;

    if (username === 'anonymous' || !subredditName) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Unable to set flair for anonymous user' },
        400
      );
    }

    const todayUtc = getTodayUtcDayKey();
    const [streak, todayRes] = await Promise.all([
      getUserStreak(username),
      getUserResult(todayUtc, username),
    ]);

    const flairText =
      todayRes?.totalStars === 9
        ? `✦ SOLA Prism Master · ${Math.max(1, streak.currentStreak)}d`
        : `☀️ SOLA · ${Math.max(1, streak.currentStreak)}d Streak`;

    await reddit.setUserFlair({
      subredditName,
      username,
      text: flairText,
      backgroundColor: '#D97706',
      textColor: 'light',
    });

    if (todayRes) {
      await saveUserResult(todayUtc, username, {
        ...todayRes,
        claimedFlair: true,
      });
    }

    return c.json<ClaimFlairResponse>(
      {
        ok: true,
        flairText,
        message: `Flair updated: ${flairText}`,
      },
      200
    );
  } catch (error) {
    console.error('SOLA /api/claim-flair error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Subreddit flair could not be updated',
      },
      500
    );
  }
});
