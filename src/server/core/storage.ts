import { redis, reddit } from '@devvit/web/server';
import { getPuzzleNumber, shiftDayKey } from '../../shared/engine';
import type {
  CommunityDayStats,
  DailyRunResult,
  LeaderboardEntry,
  UserStreakStats,
} from '../../shared/types';

const KEYS = {
  dayResults: (dayKey: string) => `sola:day:${dayKey}:results`,
  dayLb: (dayKey: string) => `sola:day:${dayKey}:lb`,
  dayTaps: (dayKey: string) => `sola:day:${dayKey}:taps`,
  dayMeta: (dayKey: string) => `sola:day:${dayKey}:meta`,
  dayShared: (dayKey: string) => `sola:day:${dayKey}:shared`,
  dayPosted: (dayKey: string) => `sola:posted:${dayKey}`,
  userStreak: (username: string) => `sola:user:${username}:streak`,
  snoovatars: 'sola:snoovatars',
};

const DEFAULT_STREAK: UserStreakStats = {
  currentStreak: 0,
  bestStreak: 0,
  totalDaysSolved: 0,
  lastSolvedDay: null,
};

export async function getUserResult(
  dayKey: string,
  username: string
): Promise<DailyRunResult | null> {
  const raw = await redis.hGet(KEYS.dayResults(dayKey), username);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DailyRunResult;
  } catch {
    return null;
  }
}

export async function saveUserResult(
  dayKey: string,
  username: string,
  result: DailyRunResult
): Promise<void> {
  await redis.hSet(KEYS.dayResults(dayKey), {
    [username]: JSON.stringify(result),
  });
}

export async function getUserStreak(username: string): Promise<UserStreakStats> {
  const raw = await redis.hGetAll(KEYS.userStreak(username));
  if (!raw || Object.keys(raw).length === 0) return { ...DEFAULT_STREAK };
  return {
    currentStreak: Number(raw.currentStreak ?? 0) || 0,
    bestStreak: Number(raw.bestStreak ?? 0) || 0,
    totalDaysSolved: Number(raw.totalDaysSolved ?? 0) || 0,
    lastSolvedDay: raw.lastSolvedDay ? raw.lastSolvedDay : null,
  };
}

export async function updateUserStreak(
  username: string,
  dayKey: string
): Promise<UserStreakStats> {
  const prev = await getUserStreak(username);
  if (prev.lastSolvedDay === dayKey) {
    return prev;
  }
  const yesterday = shiftDayKey(dayKey, -1);
  const nextCurrent =
    prev.lastSolvedDay === yesterday ? prev.currentStreak + 1 : 1;
  const nextBest = Math.max(prev.bestStreak, nextCurrent);
  const nextTotal = prev.totalDaysSolved + 1;

  const updated: UserStreakStats = {
    currentStreak: nextCurrent,
    bestStreak: nextBest,
    totalDaysSolved: nextTotal,
    lastSolvedDay: dayKey,
  };

  await redis.hSet(KEYS.userStreak(username), {
    currentStreak: String(updated.currentStreak),
    bestStreak: String(updated.bestStreak),
    totalDaysSolved: String(updated.totalDaysSolved),
    lastSolvedDay: updated.lastSolvedDay ?? '',
  });
  return updated;
}

export async function getCachedSnoovatar(username: string): Promise<string | null> {
  if (!username || username === 'anonymous') return null;
  const cached = await redis.hGet(KEYS.snoovatars, username);
  if (cached !== undefined) {
    return cached === '' ? null : cached;
  }
  try {
    const url = await reddit.getSnoovatarUrl(username);
    const val = url ?? '';
    await redis.hSet(KEYS.snoovatars, { [username]: val });
    return url ?? null;
  } catch {
    return null;
  }
}

export async function recordDailySubmission(
  dayKey: string,
  username: string,
  result: DailyRunResult
): Promise<void> {
  await saveUserResult(dayKey, username, result);
  await redis.zAdd(KEYS.dayLb(dayKey), {
    member: username,
    score: result.score,
  });
  await redis.zAdd(KEYS.dayTaps(dayKey), {
    member: username,
    score: result.totalTaps,
  });
  if (result.totalStars === 9) {
    await redis.hIncrBy(KEYS.dayMeta(dayKey), 'parMasters', 1);
  }
}

export async function getCommunityDayStats(
  dayKey: string
): Promise<CommunityDayStats> {
  const [totalSolvers, parMastersRaw] = await Promise.all([
    redis.zCard(KEYS.dayLb(dayKey)),
    redis.hGet(KEYS.dayMeta(dayKey), 'parMasters'),
  ]);

  let medianTaps: number | null = null;
  if (totalSolvers > 0) {
    const mid = Math.floor(totalSolvers / 2);
    const midEntries = await redis.zRange(KEYS.dayTaps(dayKey), mid, mid, {
      by: 'rank',
    });
    if (midEntries.length > 0) {
      medianTaps = Math.round(midEntries[0]!.score);
    }
  }

  return {
    dayKey,
    puzzleNumber: getPuzzleNumber(dayKey),
    totalSolvers,
    parMasterCount: Number(parMastersRaw ?? 0) || 0,
    medianTaps,
  };
}

export async function getLeaderboardWithRank(
  dayKey: string,
  currentUsername: string,
  limit: number = 10
): Promise<{
  leaderboard: LeaderboardEntry[];
  userRank: number | null;
  percentile: number | null;
}> {
  const lbKey = KEYS.dayLb(dayKey);
  const [topRaw, totalCount, ascRank] = await Promise.all([
    redis.zRange(lbKey, 0, Math.max(0, limit - 1), {
      by: 'rank',
      reverse: true,
    }),
    redis.zCard(lbKey),
    currentUsername && currentUsername !== 'anonymous'
      ? redis.zRank(lbKey, currentUsername)
      : Promise.resolve(undefined),
  ]);

  const entries: LeaderboardEntry[] = [];
  for (let i = 0; i < topRaw.length; i++) {
    const member = topRaw[i]!.member;
    const [res, streak, snoovatarUrl] = await Promise.all([
      getUserResult(dayKey, member),
      getUserStreak(member),
      getCachedSnoovatar(member),
    ]);
    if (!res) continue;
    entries.push({
      rank: i + 1,
      username: member,
      snoovatarUrl,
      totalStars: res.totalStars,
      totalTaps: res.totalTaps,
      totalPar: res.totalPar,
      totalHints: res.totalHints,
      elapsedSec: res.elapsedSec,
      streak: streak.currentStreak,
      isCurrentUser: member === currentUsername,
    });
  }

  let userRank: number | null = null;
  let percentile: number | null = null;
  if (ascRank !== undefined && totalCount > 0) {
    // zRank returns 0-based ascending rank; higher score = better rank
    userRank = totalCount - ascRank;
    percentile = Math.max(1, Math.min(100, Math.ceil((userRank / totalCount) * 100)));
  }

  return { leaderboard: entries, userRank, percentile };
}

export async function getSharedCommentId(
  dayKey: string,
  username: string
): Promise<string | null> {
  const val = await redis.hGet(KEYS.dayShared(dayKey), username);
  return val ?? null;
}

export async function markSharedComment(
  dayKey: string,
  username: string,
  commentId: string
): Promise<void> {
  await redis.hSet(KEYS.dayShared(dayKey), { [username]: commentId });
}

export async function hasPostedDaily(dayKey: string): Promise<boolean> {
  const val = await redis.get(KEYS.dayPosted(dayKey));
  return Boolean(val);
}

export async function markPostedDaily(
  dayKey: string,
  postId: string
): Promise<void> {
  await redis.set(KEYS.dayPosted(dayKey), postId);
}
