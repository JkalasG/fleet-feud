// Comprobaciones comunes a disparar, espiar y mover.
import {
  endOfDay,
  GameError,
  hourSlot,
  nextSlotAt,
  type Ctx,
} from './context.ts';
import { getBattle, type BattleRecord } from './battle.ts';
import { getPlayer, isBanned, type PlayerRecord } from './join.ts';
import { keys } from './keys.ts';

export type Actor = { battle: BattleRecord; player: PlayerRecord };

/** El jugador debe estar unido a una batalla abierta y no estar excluido. */
export const requirePlayer = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<Actor> => {
  const battle = await getBattle(ctx, day);
  if (!battle) throw new GameError('no_battle', 'No hay batalla hoy');
  if (await isBanned(ctx, userId)) {
    throw new GameError('banned', 'Estás excluido del juego');
  }
  if (battle.status !== 'open' || ctx.now() >= endOfDay(day)) {
    throw new GameError('battle_closed', 'La batalla ya terminó');
  }
  const player = await getPlayer(ctx, day, userId);
  if (!player) throw new GameError('not_joined', 'Primero elige un bando');
  return { battle, player };
};

export const isSunk = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<boolean> =>
  (await ctx.store.hGet(keys.sunk(day), userId)) !== undefined;

export type ActionKind = 'shot' | 'spy';

const slotField = (kind: ActionKind, userId: string, slot: number): string =>
  `${kind === 'shot' ? 's' : 'y'}:${userId}:${slot}`;

/** ¿Tiene el jugador la acción disponible en la franja horaria actual? */
export const isActionReady = async (
  ctx: Ctx,
  day: string,
  userId: string,
  kind: ActionKind
): Promise<boolean> =>
  ctx.unlimited === true ||
  (await ctx.store.hGet(
    keys.cooldowns(day),
    slotField(kind, userId, hourSlot(ctx.now()))
  )) === undefined;

/**
 * Reserva de forma atómica la acción de esta hora. Si ya se usó lanza `cooldown`.
 * Devuelve una función para devolver la acción si luego la jugada resulta inválida.
 */
export const reserveAction = async (
  ctx: Ctx,
  day: string,
  userId: string,
  kind: ActionKind
): Promise<() => Promise<void>> => {
  if (ctx.unlimited === true) return async () => undefined;
  const field = slotField(kind, userId, hourSlot(ctx.now()));
  const reserved = await ctx.store.hSetNX(
    keys.cooldowns(day),
    field,
    String(ctx.now())
  );
  if (reserved === 0) {
    throw new GameError('cooldown', 'Ya usaste tu acción de esta hora', {
      nextActionAt: nextSlotAt(ctx.now()),
    });
  }
  return async () => {
    await ctx.store.hDel(keys.cooldowns(day), [field]);
  };
};
