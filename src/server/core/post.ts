import { reddit } from '@devvit/web/server';
import { getPuzzleNumber, getTodayUtcDayKey } from '../../shared/engine';

export async function createDailySolaPost(dayKey?: string) {
  const targetDay = dayKey ?? getTodayUtcDayKey();
  const puzzleNumber = getPuzzleNumber(targetDay);

  return await reddit.submitCustomPost({
    title: `SOLA #${puzzleNumber} — Daily Chromatic Optics (${targetDay})`,
    entry: 'default',
    postData: {
      dayKey: targetDay,
      puzzleNumber,
    },
  });
}
