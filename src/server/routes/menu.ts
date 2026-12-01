import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { getTodayUtcDayKey } from '../../shared/engine';
import { createDailySolaPost } from '../core/post';
import { getCommunityDayStats, markPostedDaily } from '../core/storage';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const todayUtc = getTodayUtcDayKey();
    const post = await createDailySolaPost(todayUtc);
    await markPostedDaily(todayUtc, post.id);

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error('Error creating SOLA post:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create SOLA post',
      },
      400
    );
  }
});

menu.post('/stats', async (c) => {
  try {
    const todayUtc = getTodayUtcDayKey();
    const stats = await getCommunityDayStats(todayUtc);
    const parPct =
      stats.totalSolvers > 0
        ? Math.round((stats.parMasterCount / stats.totalSolvers) * 100)
        : 0;
    const medianLabel =
      stats.medianTaps !== null ? ` · Median ${stats.medianTaps} taps` : '';

    return c.json<UiResponse>(
      {
        showToast: `SOLA #${stats.puzzleNumber}: ${stats.totalSolvers} solvers · ${parPct}% Par Masters${medianLabel}`,
      },
      200
    );
  } catch (error) {
    console.error('Error fetching SOLA stats:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Could not load SOLA daily stats',
      },
      400
    );
  }
});
