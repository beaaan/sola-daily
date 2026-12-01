import type { DailyRunResult } from './types';

function formatStars(stars: 1 | 2 | 3): string {
  return '✦'.repeat(stars) + '✧'.repeat(3 - stars);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

/**
 * Formats a compact, spoiler-free Reddit comment & clipboard share card.
 */
export function buildShareCard(
  result: DailyRunResult,
  options?: {
    streak?: number;
    percentile?: number | null;
    subredditName?: string;
  }
): string {
  const stageNames = ['Dawn  ', 'Fusion', 'Prism '] as const;
  const romans = ['I.  ', 'II. ', 'III.'] as const;

  const lines: string[] = [
    `☀️ SOLA #${result.puzzleNumber} — ${result.dayKey}`,
  ];

  for (let i = 0; i < 3; i++) {
    const s = result.stages[i]!;
    const hintTag = s.hints > 0 ? ` · ${s.hints}💡` : '';
    lines.push(
      `${romans[i]} ${stageNames[i]} ${formatStars(s.stars)}  (${s.taps}/${s.par} taps${hintTag})`
    );
  }

  const metaParts: string[] = [
    `⚡ ${result.totalTaps} taps (Par ${result.totalPar})`,
    `⏱ ${formatDuration(result.elapsedSec)}`,
  ];
  if (options?.streak && options.streak > 0) {
    metaParts.push(`🔥 ${options.streak}d streak`);
  }
  lines.push(metaParts.join(' · '));

  if (options?.percentile !== null && options?.percentile !== undefined && options.subredditName) {
    lines.push(`Top ${Math.max(1, options.percentile)}% in r/${options.subredditName}`);
  }

  return lines.join('\n');
}
