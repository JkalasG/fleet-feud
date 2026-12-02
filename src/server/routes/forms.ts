// Formularios del menú de moderadores. Cada uno responde con un aviso (toast).
import { Hono, type Context } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { reddit } from '@devvit/web/server';
import { liveCtx } from '../core/devvit.ts';
import { GameError } from '../core/context.ts';
import { keys } from '../core/keys.ts';
import { addQuestions, banUser, renameShip, replaceQuestion, unbanUser } from '../core/moderation.ts';

export const forms = new Hono();

type FormValues = Record<string, unknown>;

const text = (values: FormValues, name: string): string => {
  const value = values[name];
  return typeof value === 'string' ? value.trim() : '';
};

const cleanName = (raw: string): string => raw.replace(/^u\//i, '').trim();

const lookup = async (username: string): Promise<{ userId: string; username: string }> => {
  const user = await reddit.getUserByUsername(cleanName(username));
  if (!user) throw new GameError('invalid', `User u/${cleanName(username)} not found`);
  return { userId: user.id, username: user.username };
};

const todayBattleDay = async (): Promise<string | null> =>
  (await liveCtx().store.get(keys.currentDay)) ?? null;

const run = async (
  c: Context,
  action: (values: FormValues) => Promise<string>
): Promise<Response> => {
  try {
    const values: FormValues = await c.req.json();
    return c.json<UiResponse>({ showToast: await action(values) }, 200);
  } catch (error) {
    console.error('Error en un formulario de moderación:', error);
    const message = error instanceof GameError ? error.message : 'Something went wrong';
    return c.json<UiResponse>({ showToast: message }, 400);
  }
};

forms.post('/replace-question', (c) =>
  run(c, async (values) => {
    const day = await todayBattleDay();
    if (!day) throw new GameError('no_battle', 'There is no battle today');
    await replaceQuestion(liveCtx(), { day, line: text(values, 'line') });
    return "Today's question was replaced";
  })
);

forms.post('/rename-ship', (c) =>
  run(c, async (values) => {
    const target = await lookup(text(values, 'username'));
    const name = await renameShip(liveCtx(), { ...target, name: text(values, 'name'), day: await todayBattleDay() });
    return `Ship of u/${target.username} renamed to ${name}`;
  })
);

forms.post('/ban-user', (c) =>
  run(c, async (values) => {
    const target = await lookup(text(values, 'username'));
    if (values.undo === true) {
      await unbanUser(liveCtx(), target);
      return `u/${target.username} can play again`;
    }
    await banUser(liveCtx(), target);
    return `u/${target.username} was banned from Fleet Feud`;
  })
);

forms.post('/add-questions', (c) =>
  run(c, async (values) => {
    const result = await addQuestions(liveCtx(), text(values, 'questions'));
    const skipped = result.rejected.length > 0 ? `, ${result.rejected.length} line(s) skipped` : '';
    return `${result.added} question(s) added${skipped}`;
  })
);
