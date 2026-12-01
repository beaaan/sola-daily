import { useState } from 'react';
import { buildShareCard, formatDuration } from '../../shared/share';
import type {
  CommunityDayStats,
  DailyRunResult,
  LeaderboardEntry,
  UserStreakStats,
} from '../../shared/types';
import { postClaimFlair, postShareComment, safeNavigate, safeToast } from '../api';

type EndScorecardProps = {
  result: DailyRunResult;
  streak: UserStreakStats;
  community: CommunityDayStats;
  leaderboard: LeaderboardEntry[];
  userRank: number | null;
  percentile: number | null;
  subredditName: string;
  isArchive: boolean;
  isPractice: boolean;
  onOpenArchive: () => void;
  onPlayPractice: () => void;
  onToast: (msg: string) => void;
};

function StarRow({ stars }: { stars: 1 | 2 | 3 }) {
  return (
    <span className="tracking-wider text-sm" style={{ color: 'var(--sola-accent)' }}>
      {'✦'.repeat(stars)}
      <span style={{ opacity: 0.28 }}>{'✧'.repeat(3 - stars)}</span>
    </span>
  );
}

export function EndScorecard({
  result,
  streak,
  community,
  leaderboard,
  userRank,
  percentile,
  subredditName,
  isArchive,
  isPractice,
  onOpenArchive,
  onPlayPractice,
  onToast,
}: EndScorecardProps) {
  const [tab, setTab] = useState<'scorecard' | 'leaderboard'>('scorecard');
  const [sharing, setSharing] = useState(false);
  const [sharedUrl, setSharedUrl] = useState<string | null>(null);
  const [sharedDone, setSharedDone] = useState(Boolean(result.sharedToComments));
  const [claimingFlair, setClaimingFlair] = useState(false);
  const [flairDone, setFlairDone] = useState(Boolean(result.claimedFlair));

  const shareText = buildShareCard(result, {
    streak: streak.currentStreak,
    percentile,
    subredditName,
  });

  const handlePostComment = async () => {
    if (sharing || isPractice) return;
    setSharing(true);
    try {
      const res = await postShareComment(result.dayKey);
      setSharedDone(true);
      if (res.commentUrl) setSharedUrl(res.commentUrl);
      safeToast(res.message, onToast);
    } catch (err) {
      safeToast(
        err instanceof Error ? err.message : 'Could not post comment',
        onToast
      );
    } finally {
      setSharing(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      safeToast('Spoiler-free card copied!', onToast);
    } catch {
      safeToast('Copy unavailable in this browser', onToast);
    }
  };

  const handleClaimFlair = async () => {
    if (claimingFlair || flairDone) return;
    setClaimingFlair(true);
    try {
      const res = await postClaimFlair();
      setFlairDone(true);
      safeToast(res.message, onToast);
    } catch (err) {
      safeToast(
        err instanceof Error ? err.message : 'Could not update flair',
        onToast
      );
    } finally {
      setClaimingFlair(false);
    }
  };

  const stageNames = ['Dawn', 'Fusion', 'Prism'] as const;
  const romans = ['I', 'II', 'III'] as const;

  return (
    <div
      className="sola-enter w-full max-w-[440px] mx-auto rounded-2xl border p-4 sm:p-5 flex flex-col gap-3.5"
      style={{
        backgroundColor: 'var(--sola-surface)',
        borderColor: 'var(--sola-border-strong)',
        boxShadow: '0 14px 36px rgba(0,0,0,0.14)',
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="text-[11px] uppercase tracking-[0.16em] font-semibold px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: 'var(--sola-accent-soft)',
                color: 'var(--sola-accent)',
              }}
            >
              {isPractice
                ? 'Practice Run'
                : isArchive
                  ? `Archive · #${result.puzzleNumber}`
                  : `SOLA #${result.puzzleNumber}`}
            </span>
            {!isPractice && streak.currentStreak > 0 && (
              <span
                className="text-xs font-semibold tabular-nums"
                style={{ color: 'var(--sola-accent)' }}
              >
                🔥 {streak.currentStreak}d
              </span>
            )}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold mt-1 tracking-tight">
            {result.totalStars === 9
              ? 'Pure Radiance'
              : result.totalStars >= 7
                ? 'Chromatic Mastery'
                : 'Triad Complete'}
          </h2>
        </div>
        <div className="text-right">
          <div
            className="text-xl font-bold tabular-nums leading-none"
            style={{ color: 'var(--sola-accent)' }}
          >
            {result.totalStars}/9 ✦
          </div>
          {percentile !== null && !isPractice && (
            <div className="text-[11px] mt-1 font-medium" style={{ color: 'var(--sola-muted)' }}>
              Top {percentile}% · #{userRank}
            </div>
          )}
        </div>
      </div>

      {/* Single-Screen Segmented Tabs */}
      {!isPractice && (
        <div
          className="grid grid-cols-2 p-1 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--sola-tray)',
            borderColor: 'var(--sola-border)',
          }}
        >
          <button
            type="button"
            onClick={() => setTab('scorecard')}
            className="py-1.5 rounded-lg transition-all cursor-pointer"
            style={{
              backgroundColor:
                tab === 'scorecard' ? 'var(--sola-surface)' : 'transparent',
              color:
                tab === 'scorecard' ? 'var(--sola-ink)' : 'var(--sola-muted)',
              boxShadow:
                tab === 'scorecard' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            Scorecard
          </button>
          <button
            type="button"
            onClick={() => setTab('leaderboard')}
            className="py-1.5 rounded-lg transition-all cursor-pointer"
            style={{
              backgroundColor:
                tab === 'leaderboard' ? 'var(--sola-surface)' : 'transparent',
              color:
                tab === 'leaderboard' ? 'var(--sola-ink)' : 'var(--sola-muted)',
              boxShadow:
                tab === 'leaderboard' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            Leaderboard ({community.totalSolvers})
          </button>
        </div>
      )}

      {tab === 'scorecard' ? (
        <>
          {/* 3-Stage Summary Rows */}
          <div
            className="rounded-xl border divide-y"
            style={{
              backgroundColor: 'var(--sola-tray)',
              borderColor: 'var(--sola-border)',
            }}
          >
            {result.stages.map((s, idx) => (
              <div
                key={s.stageId}
                className="flex items-center justify-between px-3 py-2 text-xs sm:text-sm"
                style={{ borderColor: 'var(--sola-border)' }}
              >
                <div className="flex items-center gap-2 font-medium">
                  <span
                    className="w-5 text-center font-display font-bold"
                    style={{ color: 'var(--sola-muted)' }}
                  >
                    {romans[idx]}
                  </span>
                  <span>{stageNames[idx]}</span>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span style={{ color: 'var(--sola-muted)' }}>
                    {s.taps}/{s.par} taps
                  </span>
                  <StarRow stars={s.stars} />
                </div>
              </div>
            ))}
          </div>

          {/* Core Metrics Strip */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div
              className="rounded-xl border py-2 px-1"
              style={{ borderColor: 'var(--sola-border)' }}
            >
              <div className="text-base font-bold tabular-nums">
                {result.totalTaps}
                <span className="text-xs font-normal" style={{ color: 'var(--sola-muted)' }}>
                  /{result.totalPar}
                </span>
              </div>
              <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--sola-muted)' }}>
                Taps / Par
              </div>
            </div>
            <div
              className="rounded-xl border py-2 px-1"
              style={{ borderColor: 'var(--sola-border)' }}
            >
              <div className="text-base font-bold tabular-nums">
                {formatDuration(result.elapsedSec)}
              </div>
              <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--sola-muted)' }}>
                Time
              </div>
            </div>
            <div
              className="rounded-xl border py-2 px-1"
              style={{ borderColor: 'var(--sola-border)' }}
            >
              <div className="text-base font-bold tabular-nums">
                {isPractice ? '∞' : `${streak.bestStreak}d`}
              </div>
              <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--sola-muted)' }}>
                Best Streak
              </div>
            </div>
          </div>

          {/* Primary Reddit Community Actions */}
          <div className="flex flex-col gap-2">
            {!isPractice && (
              <button
                type="button"
                onClick={handlePostComment}
                disabled={sharing}
                data-testid="share-comment-btn"
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-sm text-white transition-all cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: sharedDone ? '#059669' : 'var(--sola-cta)',
                }}
              >
                {sharing
                  ? 'Posting to thread...'
                  : sharedDone
                    ? '✓ Shared to Reddit Comments'
                    : 'Post Scorecard to Comments'}
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  borderColor: 'var(--sola-border-strong)',
                  backgroundColor: 'var(--sola-tray)',
                }}
              >
                Copy Result Card
              </button>
              {!isPractice && !isArchive ? (
                <button
                  type="button"
                  onClick={handleClaimFlair}
                  disabled={claimingFlair || flairDone}
                  className="py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-65"
                  style={{
                    borderColor: 'var(--sola-border-strong)',
                    backgroundColor: 'var(--sola-tray)',
                  }}
                >
                  {flairDone ? '✓ Flair Claimed' : 'Claim Streak Flair'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPlayPractice}
                  className="py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    borderColor: 'var(--sola-border-strong)',
                    backgroundColor: 'var(--sola-tray)',
                  }}
                >
                  New Practice Triad
                </button>
              )}
            </div>

            {sharedUrl && (
              <button
                type="button"
                onClick={() => safeNavigate(sharedUrl)}
                className="text-xs underline underline-offset-2 text-center cursor-pointer"
                style={{ color: 'var(--sola-accent)' }}
              >
                View your comment in r/{subredditName} →
              </button>
            )}
          </div>
        </>
      ) : (
        /* Leaderboard Tab */
        <div className="flex flex-col gap-2">
          <div className="max-h-[220px] overflow-y-auto flex flex-col gap-1.5 pr-0.5">
            {leaderboard.length === 0 ? (
              <div
                className="text-center py-8 text-xs"
                style={{ color: 'var(--sola-muted)' }}
              >
                You are the first optical pioneer on today’s board!
              </div>
            ) : (
              leaderboard.map((entry) => (
                <div
                  key={entry.username}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-xs"
                  style={{
                    backgroundColor: entry.isCurrentUser
                      ? 'var(--sola-accent-soft)'
                      : 'var(--sola-tray)',
                    borderColor: entry.isCurrentUser
                      ? 'var(--sola-accent)'
                      : 'var(--sola-border)',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-5 text-center font-bold tabular-nums"
                      style={{ color: 'var(--sola-muted)' }}
                    >
                      {entry.rank}
                    </span>
                    {entry.snoovatarUrl ? (
                      <img
                        src={entry.snoovatarUrl}
                        alt=""
                        className="w-6 h-6 rounded-full object-cover border shrink-0"
                        style={{ borderColor: 'var(--sola-border-strong)' }}
                      />
                    ) : (
                      <div
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold uppercase shrink-0"
                        style={{
                          backgroundColor: 'var(--sola-surface)',
                          color: 'var(--sola-accent)',
                        }}
                      >
                        {entry.username.slice(0, 1)}
                      </div>
                    )}
                    <span className="font-semibold truncate">
                      u/{entry.username}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                    <span style={{ color: 'var(--sola-accent)' }}>
                      {entry.totalStars}✦
                    </span>
                    <span>
                      {entry.totalTaps}/{entry.totalPar}
                    </span>
                    <span style={{ color: 'var(--sola-muted)' }}>
                      {formatDuration(entry.elapsedSec)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
          {community.medianTaps !== null && (
            <div
              className="text-[11px] text-center"
              style={{ color: 'var(--sola-muted)' }}
            >
              r/{subredditName} today: {community.totalSolvers} solved · Median{' '}
              {community.medianTaps} taps · {community.parMasterCount} Par Masters
            </div>
          )}
        </div>
      )}

      {/* Footer Archive / Replay Hook */}
      <div
        className="flex items-center justify-between pt-2 border-t text-xs"
        style={{ borderColor: 'var(--sola-border)', color: 'var(--sola-muted)' }}
      >
        <button
          type="button"
          onClick={onOpenArchive}
          className="font-medium hover:underline cursor-pointer"
          style={{ color: 'var(--sola-ink)' }}
        >
          7-Day Archive →
        </button>
        <button
          type="button"
          onClick={onPlayPractice}
          className="font-medium hover:underline cursor-pointer"
          style={{ color: 'var(--sola-accent)' }}
        >
          Practice Mode
        </button>
      </div>
    </div>
  );
}
