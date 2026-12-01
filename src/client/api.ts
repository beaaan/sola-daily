import { navigateTo, requestExpandedMode, showToast } from '@devvit/web/client';
import { getPuzzleNumber, getTodayUtcDayKey } from '../shared/engine';
import type {
  ClaimFlairResponse,
  CompleteRequest,
  CompleteResponse,
  InitResponse,
  ShareCommentResponse,
} from '../shared/types';

export function safeToast(
  message: string,
  localFallback?: (msg: string) => void
): void {
  try {
    showToast(message);
  } catch {
    // Outside Devvit iframe (e.g. local preview)
  }
  if (localFallback) localFallback(message);
}

export function safeNavigate(url: string): void {
  try {
    navigateTo(url);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function safeOpenGame(event: MouseEvent): void {
  try {
    requestExpandedMode(event, 'game');
  } catch {
    // Local preview fallback: navigate directly to game.html
    window.location.href = '/game.html';
  }
}

export async function fetchInit(dayKey?: string): Promise<InitResponse> {
  const qs = dayKey ? `?day=${encodeURIComponent(dayKey)}` : '';
  const res = await fetch(`/api/init${qs}`);
  if (!res.ok) {
    throw new Error(`Init failed (${res.status})`);
  }
  return (await res.json()) as InitResponse;
}

export function buildOfflineInit(dayKey?: string): InitResponse {
  const todayUtc = getTodayUtcDayKey();
  const resolved = dayKey ?? todayUtc;
  return {
    username: 'local_player',
    snoovatarUrl: null,
    subredditName: 'soladaily',
    postId: 't3_local',
    dayKey: resolved,
    todayUtc,
    puzzleNumber: getPuzzleNumber(resolved),
    savedResult: null,
    streak: {
      currentStreak: 0,
      bestStreak: 0,
      totalDaysSolved: 0,
      lastSolvedDay: null,
    },
    community: {
      dayKey: resolved,
      puzzleNumber: getPuzzleNumber(resolved),
      totalSolvers: 0,
      parMasterCount: 0,
      medianTaps: null,
    },
    leaderboard: [],
    userRank: null,
    percentile: null,
    isArchive: resolved !== todayUtc,
  };
}

export async function postComplete(
  payload: CompleteRequest
): Promise<CompleteResponse> {
  const res = await fetch('/api/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message ?? `Completion failed (${res.status})`);
  }
  return (await res.json()) as CompleteResponse;
}

export async function postShareComment(
  dayKey: string
): Promise<ShareCommentResponse> {
  const res = await fetch('/api/share-comment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dayKey }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message ?? `Share failed (${res.status})`);
  }
  return (await res.json()) as ShareCommentResponse;
}

export async function postClaimFlair(): Promise<ClaimFlairResponse> {
  const res = await fetch('/api/claim-flair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message ?? `Flair failed (${res.status})`);
  }
  return (await res.json()) as ClaimFlairResponse;
}
