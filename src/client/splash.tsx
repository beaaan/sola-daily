import './index.css';

import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  generateDailyTriad,
  getTodayUtcDayKey,
  simulateBoard,
} from '../shared/engine';
import type { InitResponse } from '../shared/types';
import { buildOfflineInit, fetchInit, safeOpenGame } from './api';
import { OpticsBoard } from './components/OpticsBoard';

export function SplashApp() {
  const [dark, setDark] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );
  const [init, setInit] = useState<InitResponse>(() =>
    buildOfflineInit(getTodayUtcDayKey())
  );
  const [previewLit, setPreviewLit] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    let active = true;
    fetchInit()
      .then((data) => {
        if (active) setInit(data);
      })
      .catch(() => {
        // Offline local preview fallback already loaded
      });
    return () => {
      active = false;
    };
  }, []);

  // Gentle kinetic light-shift teaser in the inline feed card
  useEffect(() => {
    const id = window.setInterval(() => {
      setPreviewLit((prev) => !prev);
    }, 2400);
    return () => window.clearInterval(id);
  }, []);

  const previewStage = useMemo(() => {
    const triad = generateDailyTriad(init.dayKey);
    return triad.stages[0];
  }, [init.dayKey]);

  const previewRotations = previewLit
    ? previewStage.solutionRotations
    : previewStage.initialRotations;

  const previewSim = useMemo(
    () =>
      simulateBoard(previewStage.size, previewStage.tiles, previewRotations),
    [previewStage, previewRotations]
  );

  const alreadySolved = Boolean(init.savedResult);

  return (
    <div className="h-full w-full flex flex-col items-center justify-center px-4 py-3 overflow-hidden relative">
      {/* Subtle theme toggle */}
      <button
        type="button"
        onClick={() => setDark((d) => !d)}
        aria-label="Toggle theme"
        className="absolute top-3 right-3 w-8 h-8 rounded-full border flex items-center justify-center text-xs cursor-pointer"
        style={{
          backgroundColor: 'var(--sola-surface)',
          borderColor: 'var(--sola-border)',
          color: 'var(--sola-muted)',
        }}
      >
        {dark ? '☀' : '☾'}
      </button>

      <div className="w-full max-w-[420px] flex flex-col items-center gap-3 text-center">
        {/* Title & Daily Stamp */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-2">
            <span
              className="text-[10px] uppercase tracking-[0.18em] font-semibold px-2.5 py-0.5 rounded-full"
              style={{
                backgroundColor: 'var(--sola-accent-soft)',
                color: 'var(--sola-accent)',
              }}
            >
              SOLA #{init.puzzleNumber} · {init.dayKey}
            </span>
            {init.streak.currentStreak > 0 && (
              <span
                className="text-[11px] font-bold tabular-nums"
                style={{ color: 'var(--sola-accent)' }}
              >
                🔥 {init.streak.currentStreak}d
              </span>
            )}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[0.06em] leading-none mt-0.5">
            SOLA
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--sola-muted)' }}>
            Rotate mirrors &amp; glass prisms. Fuse light. Three boards daily.
          </p>
        </div>

        {/* Live Animated Mini-Optics Preview */}
        <div className="w-[184px] h-[184px] sm:w-[200px] sm:h-[200px] shrink-0">
          <OpticsBoard
            size={previewStage.size}
            tiles={previewStage.tiles}
            rotations={previewRotations}
            sim={previewSim}
            dark={dark}
            interactive={false}
            hintRotIndex={null}
            compact
          />
        </div>

        {/* Triad Escalation Badges */}
        <div
          className="flex items-center gap-1.5 text-[11px] font-medium"
          style={{ color: 'var(--sola-muted)' }}
        >
          <span
            className="px-2 py-0.5 rounded-full border"
            style={{
              backgroundColor: 'var(--sola-surface)',
              borderColor: 'var(--sola-border)',
            }}
          >
            I · Dawn
          </span>
          <span>→</span>
          <span
            className="px-2 py-0.5 rounded-full border"
            style={{
              backgroundColor: 'var(--sola-surface)',
              borderColor: 'var(--sola-border)',
            }}
          >
            II · Fusion
          </span>
          <span>→</span>
          <span
            className="px-2 py-0.5 rounded-full border"
            style={{
              backgroundColor: 'var(--sola-surface)',
              borderColor: 'var(--sola-border)',
            }}
          >
            III · Prism
          </span>
        </div>

        {/* Primary Launch CTA */}
        <button
          type="button"
          data-testid="launch-game-btn"
          onClick={(e) => safeOpenGame(e.nativeEvent)}
          className="w-full max-w-[280px] py-3 px-6 rounded-full font-semibold text-sm text-white shadow-md transition-transform active:scale-[0.98] cursor-pointer"
          style={{
            backgroundColor: 'var(--sola-cta)',
            boxShadow: '0 8px 20px rgba(200, 116, 20, 0.3)',
          }}
        >
          {alreadySolved
            ? `View Today’s Scorecard (${init.savedResult!.totalStars}/9 ✦)`
            : 'Play Today’s SOLA'}
        </button>

        {/* Live Community Pulse */}
        <div
          className="text-[11px] tabular-nums"
          style={{ color: 'var(--sola-muted)' }}
        >
          {init.community.totalSolvers > 0
            ? `${init.community.totalSolvers} solved today in r/${init.subredditName}${
                init.community.medianTaps !== null
                  ? ` · Median ${init.community.medianTaps} taps`
                  : ''
              }`
            : `60-second daily optical triad · r/${init.subredditName}`}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SplashApp />
  </StrictMode>
);
