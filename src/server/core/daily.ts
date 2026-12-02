// Ciclo diario (00:00 UTC): cerrar la batalla anterior, comentar el resumen y crear el post nuevo.
// Es idempotente: se puede ejecutar varias veces (o con retraso) sin duplicar nada.
import { createBattle, getBattle, refreshBonus } from './battle.ts';
import {
  buildSummary,
  finalComment,
  finalizeBattle,
  type BattleSummary,
} from './close.ts';
import { dayOf, type Ctx } from './context.ts';
import { ghostsShoot, spawnGhosts } from './ghosts.ts';
import { keys } from './keys.ts';
import { bestCommunityPoll, rotationPoll, type CommentInfo } from './pollSource.ts';
import type { Poll } from '../../shared/polls.ts';

/** Lo que el ciclo necesita de Reddit; se inyecta para poder probarlo. */
export type RedditActions = {
  createPost(poll: Poll): Promise<{ id: string }>;
  postComment(postId: string, text: string): Promise<void>;
  /** Comentarios de un post, para buscar propuestas "A vs B" de la comunidad. */
  topComments(postId: string): Promise<CommentInfo[]>;
  /** Pone en el subreddit la etiqueta del bando junto al nombre del usuario. */
  setFlair(username: string, text: string): Promise<void>;
};

export type DailyResult = {
  day: string;
  /** Resumen de la batalla que se cerró en esta ejecución, si hubo alguna. */
  closed: BattleSummary | null;
  /** Post creado en esta ejecución, si hubo que crearlo. */
  created: { day: string; postId: string } | null;
};

/**
 * Encuesta de un día: la forzada por moderadores; si no, la propuesta más votada de la comunidad
 * en el post anterior; si no hay ninguna, la rotación de la lista.
 */
export const choosePoll = async (
  ctx: Ctx,
  day: string,
  reddit?: RedditActions
): Promise<Poll> => {
  const forced = await ctx.store.get(keys.pollOverride(day));
  if (!forced && reddit) {
    const previous = await ctx.store.get(keys.currentDay);
    const battle = previous && previous < day ? await getBattle(ctx, previous) : null;
    if (battle?.postId) {
      try {
        const community = await bestCommunityPoll(ctx, await reddit.topComments(battle.postId));
        if (community) return community;
      } catch (error) {
        console.error('No se pudieron leer las propuestas de la comunidad:', error);
      }
    }
  }
  return rotationPoll(ctx, day);
};

/**
 * Publica los comentarios resumen pendientes. Un día queda pendiente al cerrarse y deja de
 * estarlo cuando el comentario se publica; si Reddit falla, se reintenta en la siguiente
 * ejecución (la tarea horaria) aunque ya haya empezado otra batalla.
 */
const flushComments = async (
  ctx: Ctx,
  reddit: RedditActions
): Promise<void> => {
  const pending = Object.keys(await ctx.store.hGetAll(keys.pendingComments));
  for (const day of pending) {
    const battle = await getBattle(ctx, day);
    if (!battle || !battle.postId) {
      await ctx.store.hDel(keys.pendingComments, [day]);
      continue;
    }
    // Solo una ejecución a la vez publica el comentario de un día.
    const first = await ctx.store.hSetNX(keys.battle(day), 'commented', '1');
    if (first === 0) continue;
    try {
      const summary = await buildSummary(ctx, battle);
      await reddit.postComment(battle.postId, finalComment(summary));
      await ctx.store.hDel(keys.pendingComments, [day]);
    } catch (error) {
      console.error(`No se pudo comentar el resumen de ${day}:`, error);
      await ctx.store.hDel(keys.battle(day), ['commented']);
    }
  }
};

const closePrevious = async (
  ctx: Ctx,
  today: string
): Promise<BattleSummary | null> => {
  const current = await ctx.store.get(keys.currentDay);
  if (!current || current >= today) return null;
  if (!(await getBattle(ctx, current))) return null;

  const summary = await finalizeBattle(ctx, current);
  await ctx.store.hSet(keys.pendingComments, { [current]: '1' });
  return summary;
};

const createToday = async (
  ctx: Ctx,
  reddit: RedditActions,
  today: string
): Promise<{ day: string; postId: string } | null> => {
  if (await getBattle(ctx, today)) return null;

  const lock = await ctx.store.hSetNX(keys.creating(today), 'lock', '1');
  if (lock === 0) return null; // otra ejecución lo está creando

  try {
    const poll = await choosePoll(ctx, today, reddit);
    const post = await reddit.createPost(poll);
    await createBattle(ctx, { day: today, poll, postId: post.id });
    if (ctx.ghosts) await spawnGhosts(ctx, today, ctx.ghosts);
    return { day: today, postId: post.id };
  } catch (error) {
    await ctx.store.hDel(keys.creating(today), ['lock']);
    throw error;
  }
};

export const runDailyCycle = async (
  ctx: Ctx,
  reddit: RedditActions
): Promise<DailyResult> => {
  const today = dayOf(ctx.now());
  const closed = await closePrevious(ctx, today);
  const created = await createToday(ctx, reddit, today);
  await flushComments(ctx, reddit);
  return { day: today, closed, created };
};

/** Recalcula el bonus de bando pequeño de la batalla abierta (cada hora). */
export const runHourly = async (
  ctx: Ctx,
  reddit: RedditActions
): Promise<DailyResult> => {
  // Si el programador diario falló, la tarea horaria recupera el cambio de día.
  const result = await runDailyCycle(ctx, reddit);
  const battle = await getBattle(ctx, result.day);
  if (battle && battle.status === 'open') await refreshBonus(ctx, battle);
  if (battle && ctx.ghosts) await ghostsShoot(ctx, result.day);
  return result;
};
