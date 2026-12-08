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

menu.post('/replace-question', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: 'replaceQuestionForm',
      form: {
        title: "Replace today's question",
        description: 'Format: Question | 🍍 Option A | 🚫 Option B',
        acceptLabel: 'Replace',
        fields: [{ name: 'line', label: 'Question | Option A | Option B', type: 'string', required: true }],
      },
    },
  })
);

menu.post('/rename-ship', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: 'renameShipForm',
      form: {
        title: 'Rename a ship',
        acceptLabel: 'Rename',
        fields: [
          { name: 'username', label: 'Reddit username', type: 'string', required: true },
          { name: 'name', label: 'New ship name (max 20)', type: 'string', required: true },
        ],
      },
    },
  })
);

menu.post('/ban-user', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: 'banUserForm',
      form: {
        title: 'Ban user from Fleet Feud',
        acceptLabel: 'Apply',
        fields: [
          { name: 'username', label: 'Reddit username', type: 'string', required: true },
          { name: 'undo', label: 'Let this user play again instead', type: 'boolean' },
        ],
      },
    },
  })
);

menu.post('/add-questions', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: 'addQuestionsForm',
      form: {
        title: 'Add questions to the list',
        description: 'One per line: Question | 🍍 Option A | 🚫 Option B',
        acceptLabel: 'Add',
        fields: [{ name: 'questions', label: 'Questions', type: 'paragraph', required: true }],
      },
    },
  })
);
