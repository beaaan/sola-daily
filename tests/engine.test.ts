import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCompositeScore,
  computeStageStars,
  generateDailyTriad,
  getHintTileIndex,
  getPuzzleNumber,
  shiftDayKey,
  simulateBoard,
  solveExhaustively,
  tapsBetween,
  tileMod,
  verifyDailySubmission,
  wedgeOutputs,
} from '../src/shared/engine.ts';
import { buildShareCard, formatDuration } from '../src/shared/share.ts';

test('wedge optics physics cover apex split, side deflection, and brass back block', () => {
  // Apex points North (0):
  // Traveling South (2) hits apex -> splits East (1) and West (3)
  assert.deepEqual(wedgeOutputs(2, 0).sort(), [1, 3]);
  // Traveling East (1) or West (3) hits sloped side -> deflects North (0)
  assert.deepEqual(wedgeOutputs(1, 0), [0]);
  assert.deepEqual(wedgeOutputs(3, 0), [0]);
  // Traveling North (0) hits flat brass back -> blocked
  assert.deepEqual(wedgeOutputs(0, 0), []);
});

test('365 consecutive UTC daily triads (1,095 puzzles) are 100% solvable, unique-solution, and exact-Par', () => {
  const startDay = '2026-11-01';
  const startMs = Date.now();
  let fusionCountStage2 = 0;
  let fusionCountStage3 = 0;
  let whiteCrystalCount = 0;

  for (let d = 0; d < 365; d++) {
    const dayKey = shiftDayKey(startDay, d);
    const triad = generateDailyTriad(dayKey);

    assert.equal(triad.puzzleNumber, d + 1, `puzzleNumber mismatch for ${dayKey}`);
    assert.equal(triad.stages.length, 3);

    for (let s = 0; s < 3; s++) {
      const stage = triad.stages[s]!;
      assert.equal(stage.stageId, s);

      // 1. Initial scrambled state must NOT already be solved
      const startSim = simulateBoard(stage.size, stage.tiles, stage.initialRotations);
      assert.equal(
        startSim.solved,
        false,
        `Stage ${s} on ${dayKey} started already solved!`
      );

      // 2. Solution rotations MUST solve all crystals
      const solSim = simulateBoard(stage.size, stage.tiles, stage.solutionRotations);
      assert.equal(
        solSim.solved,
        true,
        `Stage ${s} on ${dayKey} solutionRotations failed to solve!`
      );
      assert.equal(solSim.litCount, stage.crystalCount);

      // 3. Exhaustive uniqueness check across full rotation space
      const allSolutions = solveExhaustively(stage.size, stage.tiles, 2);
      assert.equal(
        allSolutions.length,
        1,
        `Stage ${s} on ${dayKey} had ${allSolutions.length} solutions (expected exactly 1)`
      );
      assert.deepEqual(allSolutions[0], stage.solutionRotations);

      // 4. Exact Par equals minimum clockwise taps from initialRotations to solutionRotations
      const rotatables = stage.tiles
        .filter((t) => t.rotatable)
        .sort((a, b) => (a.rotIndex ?? 0) - (b.rotIndex ?? 0));
      let computedPar = 0;
      for (let i = 0; i < rotatables.length; i++) {
        computedPar += tapsBetween(
          stage.initialRotations[i]!,
          stage.solutionRotations[i]!,
          tileMod(rotatables[i]!.kind)
        );
      }
      assert.equal(
        stage.par,
        computedPar,
        `Par mismatch on ${dayKey} stage ${s}: declared ${stage.par} vs computed ${computedPar}`
      );

      if (s === 1 && stage.hasFusion) fusionCountStage2++;
      if (s === 2 && stage.hasFusion) fusionCountStage3++;
      if (stage.tiles.some((t) => t.kind === 'crystal' && t.color === 7)) {
        whiteCrystalCount++;
      }
    }

    // 5. Server anti-cheat verification passes for real solution and rejects scrambled state
    assert.equal(
      verifyDailySubmission(dayKey, [
        triad.stages[0].solutionRotations,
        triad.stages[1].solutionRotations,
        triad.stages[2].solutionRotations,
      ]),
      true
    );
    assert.equal(
      verifyDailySubmission(dayKey, [
        triad.stages[0].initialRotations,
        triad.stages[1].solutionRotations,
        triad.stages[2].solutionRotations,
      ]),
      false
    );
  }

  const elapsed = Date.now() - startMs;
  assert.equal(fusionCountStage2, 365, 'Every Stage II must require chromatic fusion');
  assert.equal(fusionCountStage3, 365, 'Every Stage III must require chromatic fusion');
  console.log(
    `[365-DAY PROOF] 1,095/1,095 puzzles verified unique & exact-Par in ${elapsed}ms (avg ${(elapsed / 365).toFixed(2)}ms/day, ${whiteCrystalCount} Sunbeam-White boards)`
  );
});

test('hint helper, scoring, and spoiler-free Reddit share card formatting', () => {
  const triad = generateDailyTriad('2026-12-02');
  assert.equal(getPuzzleNumber('2026-12-02'), 32);

  const stage = triad.stages[2];
  const hintIdx = getHintTileIndex(stage, stage.initialRotations);
  assert.notEqual(hintIdx, null);
  assert.notEqual(stage.initialRotations[hintIdx!], stage.solutionRotations[hintIdx!]);
  assert.equal(getHintTileIndex(stage, stage.solutionRotations), null);

  assert.equal(computeStageStars(5, 5, 0), 3);
  assert.equal(computeStageStars(7, 5, 1), 2);
  assert.equal(computeStageStars(12, 5, 0), 1);

  const sFast = computeCompositeScore(14, 14, 0, 42);
  const sSlow = computeCompositeScore(14, 14, 0, 90);
  const sExtraTap = computeCompositeScore(15, 14, 0, 20);
  assert.ok(sFast > sSlow);
  assert.ok(sSlow > sExtraTap);

  const card = buildShareCard(
    {
      dayKey: '2026-12-02',
      puzzleNumber: 32,
      stages: [
        { stageId: 0, taps: 3, par: 3, hints: 0, stars: 3, elapsedSec: 9 },
        { stageId: 1, taps: 5, par: 5, hints: 0, stars: 3, elapsedSec: 18 },
        { stageId: 2, taps: 8, par: 7, hints: 0, stars: 2, elapsedSec: 27 },
      ],
      totalTaps: 16,
      totalPar: 15,
      totalHints: 0,
      totalStars: 8,
      elapsedSec: 54,
      score: computeCompositeScore(16, 15, 0, 54),
      completedAt: '2026-12-02T00:00:00Z',
    },
    { streak: 5, percentile: 8, subredditName: 'soladaily' }
  );

  assert.match(card, /SOLA #32 — 2026-12-02/);
  assert.match(card, /✦✦✦/);
  assert.match(card, /🔥 5d streak/);
  assert.match(card, /Top 8% in r\/soladaily/);
  assert.equal(formatDuration(54), '0:54');
});
