import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  computeCompositeScore,
  computeStageStars,
  generateDailyTriad,
  generatePracticeTriad,
  getHintTileIndex,
  getTodayUtcDayKey,
  simulateBoard,
  tileMod,
} from '../shared/engine';
import { formatDuration } from '../shared/share';
import type {
  DailyRunResult,
  DailyTriad,
  InitResponse,
  StageId,
  StageOutcome,
} from '../shared/types';
import { buildOfflineInit, fetchInit, postComplete, safeToast } from './api';
import { solaAudio } from './audio';
import { ArchiveDrawer } from './components/ArchiveDrawer';
import { EndScorecard } from './components/EndScorecard';
import { OpticsBoard } from './components/OpticsBoard';

export function GameApp() {
  const [dark, setDark] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );
  const [muted, setMuted] = useState(false);
  const [init, setInit] = useState<InitResponse>(() =>
    buildOfflineInit(getTodayUtcDayKey())
  );
  const [isPractice, setIsPractice] = useState(false);
  const [practiceNonce, setPracticeNonce] = useState(1);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Active triad & stage state
  const [stageIdx, setStageIdx] = useState<StageId>(0);
  const [rotations, setRotations] = useState<number[]>([]);
  const [stageTaps, setStageTaps] = useState<[number, number, number]>([0, 0, 0]);
  const [stageHints, setStageHints] = useState<[number, number, number]>([0, 0, 0]);
  const [stageElapsed, setStageElapsed] = useState<[number, number, number]>([0, 0, 0]);
  const [savedStageRots, setSavedStageRots] = useState<[number[], number[], number[]]>([
    [],
    [],
    [],
  ]);
  const [hintRotIndex, setHintRotIndex] = useState<number | null>(null);
  const [stageClearing, setStageClearing] = useState(false);
  const [activeResult, setActiveResult] = useState<DailyRunResult | null>(null);
  const [elapsedTicker, setElapsedTicker] = useState(0);

  const stageStartRef = useRef<number>(0);
  const prevLitRef = useRef<number>(0);

  const showLocalToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    solaAudio.setMuted(muted);
  }, [muted]);

  const triad: DailyTriad = useMemo(() => {
    if (isPractice) {
      return generatePracticeTriad(`${init.todayUtc}-${practiceNonce}`);
    }
    return generateDailyTriad(init.dayKey);
  }, [isPractice, init.todayUtc, init.dayKey, practiceNonce]);

  const resetRunForTriad = useCallback((nextTriad: DailyTriad) => {
    setStageIdx(0);
    setRotations([...nextTriad.stages[0].initialRotations]);
    setStageTaps([0, 0, 0]);
    setStageHints([0, 0, 0]);
    setStageElapsed([0, 0, 0]);
    setSavedStageRots([
      [...nextTriad.stages[0].initialRotations],
      [...nextTriad.stages[1].initialRotations],
      [...nextTriad.stages[2].initialRotations],
    ]);
    setHintRotIndex(null);
    setStageClearing(false);
    setElapsedTicker(0);
    stageStartRef.current = Date.now();
    prevLitRef.current = 0;
  }, []);

  const loadDay = useCallback(
    async (dayKey?: string) => {
      setIsPractice(false);
      try {
        const data = await fetchInit(dayKey);
        setInit(data);
        const nextTriad = generateDailyTriad(data.dayKey);
        if (data.savedResult) {
          setActiveResult(data.savedResult);
        } else {
          setActiveResult(null);
          resetRunForTriad(nextTriad);
        }
      } catch {
        const offline = buildOfflineInit(dayKey);
        setInit(offline);
        setActiveResult(null);
        resetRunForTriad(generateDailyTriad(offline.dayKey));
      }
    },
    [resetRunForTriad]
  );

  // Initial load on mount
  useEffect(() => {
    let active = true;
    stageStartRef.current = Date.now();
    fetchInit()
      .then((data) => {
        if (!active) return;
        setInit(data);
        const nextTriad = generateDailyTriad(data.dayKey);
        if (data.savedResult) {
          setActiveResult(data.savedResult);
        } else {
          setActiveResult(null);
          resetRunForTriad(nextTriad);
        }
      })
      .catch(() => {
        if (!active) return;
        const offline = buildOfflineInit();
        setInit(offline);
        setActiveResult(null);
        resetRunForTriad(generateDailyTriad(offline.dayKey));
      });
    return () => {
      active = false;
    };
  }, [resetRunForTriad]);

  // Live timer while playing
  useEffect(() => {
    if (activeResult || stageClearing) return;
    const id = window.setInterval(() => {
      const priorSec = stageElapsed
        .slice(0, stageIdx)
        .reduce((acc, v) => acc + v, 0);
      const curSec = Math.floor((Date.now() - stageStartRef.current) / 1000);
      setElapsedTicker(priorSec + curSec);
    }, 500);
    return () => window.clearInterval(id);
  }, [activeResult, stageClearing, stageElapsed, stageIdx]);

  const stage = triad.stages[stageIdx];
  const currentRots =
    rotations.length === stage.initialRotations.length
      ? rotations
      : stage.initialRotations;

  const sim = useMemo(
    () => simulateBoard(stage.size, stage.tiles, currentRots),
    [stage, currentRots]
  );

  const finishTriad = useCallback(
    async (
      finalRots: [number[], number[], number[]],
      finalTaps: [number, number, number],
      finalHints: [number, number, number],
      finalElapsed: [number, number, number]
    ) => {
      const stages = [0, 1, 2].map((i): StageOutcome => {
        const st = triad.stages[i]!;
        const taps = Math.max(st.par, finalTaps[i]!);
        const hints = finalHints[i]!;
        const elapsedSec = Math.max(1, finalElapsed[i]!);
        return {
          stageId: i as StageId,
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
      const totalSec =
        stages[0].elapsedSec + stages[1].elapsedSec + stages[2].elapsedSec;

      const localResult: DailyRunResult = {
        dayKey: triad.dayKey,
        puzzleNumber: triad.puzzleNumber,
        stages,
        totalTaps,
        totalPar: triad.totalPar,
        totalHints,
        totalStars,
        elapsedSec: totalSec,
        score: computeCompositeScore(
          totalTaps,
          triad.totalPar,
          totalHints,
          totalSec
        ),
        completedAt: new Date().toISOString(),
      };

      if (isPractice) {
        setActiveResult(localResult);
        return;
      }

      try {
        const res = await postComplete({
          dayKey: triad.dayKey,
          finalRotations: finalRots,
          stageTaps: finalTaps,
          stageHints: finalHints,
          stageElapsedSec: finalElapsed,
          isArchive: init.isArchive,
        });
        setInit((prev) => ({
          ...prev,
          savedResult: res.result,
          streak: res.streak,
          community: res.community,
          leaderboard: res.leaderboard,
          userRank: res.userRank,
          percentile: res.percentile,
        }));
        setActiveResult(res.result);
      } catch {
        // Offline / preview fallback still displays full local scorecard
        setActiveResult(localResult);
      }
    },
    [triad, isPractice, init.isArchive]
  );

  const handleRotateTile = useCallback(
    (rotIndex: number, isWedge: boolean) => {
      if (stageClearing || activeResult) return;
      const tile = stage.tiles.find((t) => t.rotIndex === rotIndex);
      if (!tile) return;

      const mod = tileMod(tile.kind);
      const nextRots = [...currentRots];
      nextRots[rotIndex] = ((nextRots[rotIndex] ?? 0) + 1) % mod;

      const nextTaps: [number, number, number] = [...stageTaps];
      nextTaps[stageIdx] = nextTaps[stageIdx]! + 1;

      setRotations(nextRots);
      setStageTaps(nextTaps);
      if (hintRotIndex === rotIndex) setHintRotIndex(null);

      solaAudio.playRotate(isWedge);

      const nextSim = simulateBoard(stage.size, stage.tiles, nextRots);
      if (nextSim.litCount > prevLitRef.current && !nextSim.solved) {
        solaAudio.playCrystalLit(nextSim.litCount);
      }
      prevLitRef.current = nextSim.litCount;

      if (nextSim.solved) {
        const secForStage = Math.max(
          1,
          Math.round((Date.now() - stageStartRef.current) / 1000)
        );
        const nextElapsed: [number, number, number] = [...stageElapsed];
        nextElapsed[stageIdx] = secForStage;
        const nextSavedRots: [number[], number[], number[]] = [
          [...savedStageRots[0]],
          [...savedStageRots[1]],
          [...savedStageRots[2]],
        ];
        nextSavedRots[stageIdx] = nextRots;

        setStageElapsed(nextElapsed);
        setSavedStageRots(nextSavedRots);
        setStageClearing(true);
        solaAudio.playStageClear(stageIdx === 2);

        window.setTimeout(() => {
          if (stageIdx < 2) {
            const nextId = (stageIdx + 1) as StageId;
            setStageIdx(nextId);
            setRotations([...triad.stages[nextId].initialRotations]);
            setHintRotIndex(null);
            setStageClearing(false);
            stageStartRef.current = Date.now();
            prevLitRef.current = 0;
          } else {
            setStageClearing(false);
            void finishTriad(nextSavedRots, nextTaps, stageHints, nextElapsed);
          }
        }, 820);
      }
    },
    [
      stageClearing,
      activeResult,
      stage,
      currentRots,
      stageTaps,
      stageIdx,
      hintRotIndex,
      stageElapsed,
      savedStageRots,
      stageHints,
      triad,
      finishTriad,
    ]
  );

  const handleHint = () => {
    if (stageClearing || activeResult) return;
    const idx = getHintTileIndex(stage, currentRots);
    if (idx === null) return;
    setHintRotIndex(idx);
    const nextHints: [number, number, number] = [...stageHints];
    nextHints[stageIdx] = nextHints[stageIdx]! + 1;
    setStageHints(nextHints);
    solaAudio.playHint();
    safeToast('Highlighted one misaligned optical socket', showLocalToast);
  };

  const handleResetStage = () => {
    if (stageClearing || activeResult) return;
    setRotations([...stage.initialRotations]);
    setHintRotIndex(null);
    prevLitRef.current = 0;
    solaAudio.playRotate(false);
  };

  const startPractice = () => {
    const nextNonce = practiceNonce + 1;
    setPracticeNonce(nextNonce);
    setIsPractice(true);
    setActiveResult(null);
    const pTriad = generatePracticeTriad(`${init.todayUtc}-${nextNonce}`);
    resetRunForTriad(pTriad);
  };

  // Minimal contextual micro-cue (zero wall-of-text instructions!)
  const contextualCue = useMemo(() => {
    if (stageClearing) {
      const stars = computeStageStars(
        stageTaps[stageIdx]!,
        stage.par,
        stageHints[stageIdx]!
      );
      return `${stage.stageRoman} · ${stage.stageName} Illuminated  ${'✦'.repeat(stars)}`;
    }
    if (sim.crystals.some((c) => c.status === 'clash')) {
      return 'Over-mixed crystal — reroute the extra color beam';
    }
    if (stageIdx === 0 && stageTaps[0] === 0) {
      return 'Tap brass mirrors to guide light into the crystal';
    }
    if (stageIdx === 1 && stageTaps[1] < 2) {
      return 'Cross beams to fuse colors — dots show each crystal’s recipe';
    }
    if (stageIdx === 2 && stageTaps[2] < 2) {
      return 'Glass wedges split beams at the tip & deflect off sloped sides';
    }
    return null;
  }, [stageClearing, stageTaps, stageIdx, stage, stageHints, sim.crystals]);

  const currentStageTaps = stageTaps[stageIdx]!;

  return (
    <div className="h-full w-full flex flex-col justify-between px-3 py-2.5 sm:px-5 sm:py-3 overflow-hidden relative">
      {/* Focused Top Header */}
      <header className="w-full max-w-[520px] mx-auto flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-display text-lg sm:text-xl font-bold tracking-[0.07em]">
            SOLA
          </span>
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums"
            style={{
              backgroundColor: 'var(--sola-accent-soft)',
              color: 'var(--sola-accent)',
            }}
          >
            {isPractice ? 'Practice' : `#${triad.puzzleNumber}`}
          </span>
        </div>

        {/* 3-Stage Stepper */}
        {!activeResult && (
          <div className="flex items-center gap-1.5" aria-label="Stage progress">
            {triad.stages.map((st, idx) => {
              const done = idx < stageIdx || (idx === stageIdx && stageClearing);
              const active = idx === stageIdx;
              return (
                <div
                  key={st.stageId}
                  className="px-2 py-0.5 rounded-full text-[11px] font-bold transition-all"
                  style={{
                    backgroundColor: done
                      ? 'var(--sola-accent)'
                      : active
                        ? 'var(--sola-accent-soft)'
                        : 'var(--sola-tray)',
                    color: done
                      ? '#FFFFFF'
                      : active
                        ? 'var(--sola-accent)'
                        : 'var(--sola-muted)',
                    border: `1px solid ${
                      active || done ? 'var(--sola-accent)' : 'var(--sola-border)'
                    }`,
                  }}
                >
                  {st.stageRoman}
                </div>
              );
            })}
          </div>
        )}

        {/* Compact Utility Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setArchiveOpen(true)}
            aria-label="Open 7-day archive"
            data-testid="archive-btn"
            className="h-8 px-2.5 rounded-full border text-[11px] font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--sola-surface)',
              borderColor: 'var(--sola-border)',
            }}
          >
            Archive
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-8 h-8 rounded-full border flex items-center justify-center text-xs cursor-pointer"
            style={{
              backgroundColor: 'var(--sola-surface)',
              borderColor: 'var(--sola-border)',
            }}
          >
            {muted ? '🔇' : '♪'}
          </button>
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle light and dark theme"
            className="w-8 h-8 rounded-full border flex items-center justify-center text-xs cursor-pointer"
            style={{
              backgroundColor: 'var(--sola-surface)',
              borderColor: 'var(--sola-border)',
            }}
          >
            {dark ? '☀' : '☾'}
          </button>
        </div>
      </header>

      {/* Main Focal Content */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center w-full max-w-[520px] mx-auto py-1">
        {activeResult ? (
          <EndScorecard
            result={activeResult}
            streak={init.streak}
            community={init.community}
            leaderboard={init.leaderboard}
            userRank={init.userRank}
            percentile={init.percentile}
            subredditName={init.subredditName}
            isArchive={init.isArchive}
            isPractice={isPractice}
            onOpenArchive={() => setArchiveOpen(true)}
            onPlayPractice={startPractice}
            onToast={showLocalToast}
          />
        ) : (
          <div
            key={`${triad.dayKey}-${stageIdx}`}
            className="sola-enter w-full flex flex-col items-center gap-2 sm:gap-2.5"
          >
            {/* Stage Telemetry Strip */}
            <div className="w-full max-w-[448px] flex items-center justify-between px-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-sm sm:text-base">
                  {stage.stageRoman} · {stage.stageName}
                </span>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums"
                  style={{
                    backgroundColor: 'var(--sola-tray)',
                    color: 'var(--sola-muted)',
                  }}
                >
                  {sim.litCount}/{sim.totalCrystals} lit
                </span>
              </div>
              <div
                className="flex items-center gap-3 tabular-nums font-medium"
                style={{ color: 'var(--sola-muted)' }}
              >
                <span data-testid="taps-counter">
                  <strong style={{ color: 'var(--sola-ink)' }}>
                    {currentStageTaps}
                  </strong>
                  /{stage.par} par
                </span>
                <span>{formatDuration(elapsedTicker)}</span>
              </div>
            </div>

            {/* Responsive Square Optical Board — guaranteed to fit viewport cleanly */}
            <div
              className="relative shrink-0"
              style={{
                width: 'min(calc(100vw - 24px), calc(100dvh - 200px), 444px)',
                height: 'min(calc(100vw - 24px), calc(100dvh - 200px), 444px)',
              }}
            >
              <OpticsBoard
                size={stage.size}
                tiles={stage.tiles}
                rotations={currentRots}
                sim={sim}
                dark={dark}
                interactive={!stageClearing}
                hintRotIndex={hintRotIndex}
                onRotateTile={handleRotateTile}
              />

              {/* Crisp Stage-Clear Golden Pill Overlay */}
              {stageClearing && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div
                    className="sola-enter px-5 py-2.5 rounded-full font-display font-bold text-sm sm:text-base text-white shadow-xl"
                    style={{
                      backgroundColor: 'var(--sola-accent)',
                      boxShadow: '0 10px 28px rgba(200, 116, 20, 0.45)',
                    }}
                  >
                    {stage.stageName} Solved ·{' '}
                    {'✦'.repeat(
                      computeStageStars(
                        stageTaps[stageIdx]!,
                        stage.par,
                        stageHints[stageIdx]!
                      )
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Contextual Hint Bar + Clean Tactile Controls */}
            <div className="w-full max-w-[448px] flex items-center justify-between gap-2 px-1 min-h-[36px]">
              <p
                className="text-[11px] sm:text-xs leading-snug flex-1"
                style={{
                  color: stageClearing
                    ? 'var(--sola-accent)'
                    : 'var(--sola-muted)',
                  fontWeight: stageClearing ? 600 : 400,
                }}
              >
                {contextualCue ?? `${stage.size}×${stage.size} optics · Par ${stage.par}`}
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleResetStage}
                  disabled={stageClearing}
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--sola-surface)',
                    borderColor: 'var(--sola-border)',
                  }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleHint}
                  disabled={stageClearing}
                  data-testid="hint-btn"
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--sola-accent-soft)',
                    borderColor: 'var(--sola-accent)',
                    color: 'var(--sola-accent)',
                  }}
                >
                  Hint
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Subtle Footer Attribution */}
      <footer
        className="w-full max-w-[520px] mx-auto flex items-center justify-between text-[10px] shrink-0 px-1"
        style={{ color: 'var(--sola-muted)' }}
      >
        <span>
          {isPractice
            ? 'Practice · Unlimited Seeds'
            : `${triad.dayKey} UTC · r/${init.subredditName}`}
        </span>
        <span className="tabular-nums">
          {init.streak.currentStreak > 0
            ? `🔥 ${init.streak.currentStreak}d streak`
            : `u/${init.username}`}
        </span>
      </footer>

      {/* Archive Modal */}
      {archiveOpen && (
        <ArchiveDrawer
          todayUtc={init.todayUtc}
          activeDayKey={init.dayKey}
          isPractice={isPractice}
          onSelectDay={(day) => {
            void loadDay(day);
          }}
          onSelectPractice={startPractice}
          onClose={() => setArchiveOpen(false)}
        />
      )}

      {/* Local Preview Toast Banner */}
      {toastMsg && (
        <div
          className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-semibold text-white shadow-lg sola-enter"
          style={{ backgroundColor: '#1E1A16' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GameApp />
  </StrictMode>
);
