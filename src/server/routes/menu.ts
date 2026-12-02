import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { getBattle } from '../core/battle.ts';
import { runDailyCycle } from '../core/daily.ts';
import { liveCtx } from '../core/devvit.ts';
import { liveReddit } from '../core/redditActions.ts';

export const menu = new Hono();

/**
 * Crea (o recupera) la batalla de hoy. Sirve de recuperación manual si el programador
 * falla; si ya existe, no publica un post nuevo y lleva al que hay.
 */
menu.post('/post-create', async (c) => {
  try {
    const ctx = liveCtx();
    const result = await runDailyCycle(ctx, liveReddit);
    const battle = await getBattle(ctx, result.day);

    if (!battle?.postId) {
      return c.json<UiResponse>({ showToast: 'No battle post found' }, 400);
    }
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${battle.postId.replace('t3_', '')}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating battle post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

menu.post('/example-form', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'exampleForm',
        form: {
          title: 'Example form',
          fields: [{ name: 'message', label: 'Message', type: 'string' }],
        },
      },
    },
    200
  );
});
