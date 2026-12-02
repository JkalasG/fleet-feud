import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { runDailyCycle } from '../core/daily.ts';
import { liveCtx } from '../core/devvit.ts';
import { liveReddit } from '../core/redditActions.ts';

export const triggers = new Hono();

// Al instalar la app se crea la batalla de hoy, para que haya algo que jugar desde el primer momento.
triggers.post('/on-app-install', async (c) => {
  try {
    const result = await runDailyCycle(liveCtx(), liveReddit);
    const input = await c.req.json<OnAppInstallRequest>();

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Battle ${result.day} ready in ${context.subredditName} (post: ${
          result.created?.postId ?? 'already existed'
        }, trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating battle on install: ${error}`);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to create the battle post',
      },
      400
    );
  }
});
