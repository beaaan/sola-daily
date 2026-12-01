import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { getTodayUtcDayKey } from '../../shared/engine';
import { createDailySolaPost } from '../core/post';
import { hasPostedDaily, markPostedDaily } from '../core/storage';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const todayUtc = getTodayUtcDayKey();
    const alreadyPosted = await hasPostedDaily(todayUtc);
    let postId = 'existing';

    if (!alreadyPosted) {
      const post = await createDailySolaPost(todayUtc);
      postId = post.id;
      await markPostedDaily(todayUtc, post.id);
    }

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `SOLA installed in r/${context.subredditName} (post: ${postId}, trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error('Error on SOLA app install:', error);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to create initial SOLA daily post',
      },
      400
    );
  }
});
