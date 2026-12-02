// Herramientas de moderación: excluir usuarios, renombrar barcos, cambiar la pregunta y añadir preguntas.
import { getBattle } from './battle.ts';
import { GameError, type Ctx } from './context.ts';
import { keys } from './keys.ts';
import { addExtraPolls } from './pollSource.ts';
import { getOrCreateShip } from './ships.ts';
import { parseQuestionLines } from '../../shared/community.ts';
import { checkShipName } from '../../shared/ship.ts';

/** Excluye a un usuario del juego (por id y por nombre, para ignorar también sus propuestas). */
export const banUser = async (
  ctx: Ctx,
  input: { userId: string; username: string }
): Promise<void> => {
  const at = String(ctx.now());
  await ctx.store.hSet(keys.banned, {
    [input.userId]: at,
    [`name:${input.username.toLowerCase()}`]: at,
  });
};

export const unbanUser = async (
  ctx: Ctx,
  input: { userId: string; username: string }
): Promise<void> => {
  await ctx.store.hDel(keys.banned, [input.userId, `name:${input.username.toLowerCase()}`]);
};

/** Cambia el nombre del barco de un usuario (para nombres inapropiados). Pasa el mismo filtro. */
export const renameShip = async (
  ctx: Ctx,
  input: { userId: string; username: string; name: string; day: string | null }
): Promise<string> => {
  const checked = checkShipName(input.name);
  if (!checked.ok) throw new GameError('invalid', 'Ese nombre no es válido');
  await getOrCreateShip(ctx, input.userId, input.username);
  await ctx.store.hSet(keys.ship(input.userId), { name: checked.name });
  if (input.day && (await ctx.store.hGet(keys.player(input.day, input.userId), 'side'))) {
    await ctx.store.hSet(keys.player(input.day, input.userId), { shipName: checked.name });
  }
  return checked.name;
};

/** Cambia la pregunta de la batalla abierta. Es una herramienta de emergencia (por ejemplo, tema inapropiado). */
export const replaceQuestion = async (ctx: Ctx, input: { day: string; line: string }): Promise<void> => {
  const battle = await getBattle(ctx, input.day);
  if (!battle) throw new GameError('no_battle', 'No hay batalla hoy');
  if (battle.status !== 'open') throw new GameError('battle_closed', 'La batalla ya terminó');
  const { polls } = parseQuestionLines(input.line, 'replaced');
  const poll = polls[0];
  if (!poll) throw new GameError('invalid', 'Usa el formato: Question | Option A | Option B');
  await ctx.store.hSet(keys.battle(input.day), {
    pollId: poll.id,
    question: poll.question,
    optionA: poll.optionA,
    optionB: poll.optionB,
    emojiA: poll.emojiA,
    emojiB: poll.emojiB,
    suggestedBy: '',
  });
};

/** Añade preguntas a la rotación. Devuelve cuántas se añadieron y las líneas rechazadas. */
export const addQuestions = async (
  ctx: Ctx,
  text: string
): Promise<{ added: number; rejected: string[] }> => {
  const { polls, rejected } = parseQuestionLines(text, `mod-${ctx.now()}`);
  await addExtraPolls(ctx, polls);
  return { added: polls.length, rejected };
};
