// De dónde sale la encuesta de cada día: la forzada por moderadores, la más votada de la comunidad
// o la rotación de la lista (la del creador más las que añaden los moderadores).
import type { Ctx } from './context.ts';
import { keys } from './keys.ts';
import { COMMUNITY_MIN_VOTES, parseVersus } from '../../shared/community.ts';
import { POLLS, pollForDay, type Poll } from '../../shared/polls.ts';

/** Comentario de un post, tal como lo necesita la elección de encuesta. */
export type CommentInfo = { id: string; author: string; body: string; score: number };

const parsePoll = (raw: string): Poll | null => {
  try {
    const value: Partial<Poll> = JSON.parse(raw);
    if (
      typeof value.id === 'string' &&
      typeof value.question === 'string' &&
      typeof value.optionA === 'string' &&
      typeof value.optionB === 'string'
    ) {
      return {
        id: value.id,
        question: value.question,
        optionA: value.optionA,
        optionB: value.optionB,
        emojiA: value.emojiA ?? '',
        emojiB: value.emojiB ?? '',
        ...(value.suggestedBy ? { suggestedBy: value.suggestedBy } : {}),
      };
    }
  } catch {
    // Dato corrupto: se ignora.
  }
  return null;
};

/** Preguntas añadidas por moderadores (se guardan en Redis, ordenadas por id). */
export const extraPolls = async (ctx: Ctx): Promise<Poll[]> => {
  const raw = await ctx.store.hGetAll(keys.extraPolls);
  return Object.keys(raw)
    .sort()
    .flatMap((id) => {
      const poll = parsePoll(raw[id] ?? '');
      return poll ? [poll] : [];
    });
};

export const addExtraPolls = async (ctx: Ctx, polls: Poll[]): Promise<void> => {
  for (const poll of polls) {
    await ctx.store.hSet(keys.extraPolls, { [poll.id]: JSON.stringify(poll) });
  }
};

export const allPolls = async (ctx: Ctx): Promise<Poll[]> => [...POLLS, ...(await extraPolls(ctx))];

/** Encuesta de un día: la forzada por moderadores si existe, si no la rotación de la lista completa. */
export const rotationPoll = async (ctx: Ctx, day: string): Promise<Poll> => {
  const forced = await ctx.store.get(keys.pollOverride(day));
  const pool = await allPolls(ctx);
  return pool.find((poll) => poll.id === forced) ?? pollForDay(day, pool);
};

/**
 * Mejor propuesta de la comunidad entre los comentarios del post anterior: formato "A vs B",
 * al menos COMMUNITY_MIN_VOTES votos y autor no excluido. Gana la más votada; a igualdad, la primera.
 */
export const bestCommunityPoll = async (
  ctx: Ctx,
  comments: CommentInfo[]
): Promise<Poll | null> => {
  let best: { poll: Poll; score: number } | null = null;
  for (const comment of comments) {
    if (comment.score < COMMUNITY_MIN_VOTES) continue;
    if ((await ctx.store.hGet(keys.banned, `name:${comment.author.toLowerCase()}`)) !== undefined) continue;
    const poll = parseVersus(comment.body, `c:${comment.id}`, comment.author);
    if (poll && (!best || comment.score > best.score)) best = { poll, score: comment.score };
  }
  return best?.poll ?? null;
};
