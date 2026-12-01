import { Hono } from 'hono';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { getTodayUtcDayKey } from '../../shared/engine';
import { createDailySolaPost } from '../core/post';
import { hasPostedDaily, markPostedDaily } from '../core/storage';

export const schedulerRoutes = new Hono();

schedulerRoutes.post('/daily-post', async (c) => {
  try {
    await c.req.json<TaskRequest>();
    const todayUtc = getTodayUtcDayKey();
    const alreadyPosted = await hasPostedDaily(todayUtc);

    if (!alreadyPosted) {
      const post = await createDailySolaPost(todayUtc);
      await markPostedDaily(todayUtc, post.id);
      console.log(`SOLA cron created daily post ${post.id} for ${todayUtc}`);
    } else {
      console.log(`SOLA cron skipped duplicate post for ${todayUtc}`);
    }

    return c.json<TaskResponse>({ status: 'ok' }, 200);
  } catch (error) {
    console.error('SOLA scheduler daily-post error:', error);
    return c.json<TaskResponse>({ status: 'error' }, 500);
  }
});
