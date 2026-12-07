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
import {
  hpLeft,
  MAX_SHOTS,
  nextShotSlotAt,
  shotSlotAt,
  usableShotSlots,
} from '../../shared/rules.ts';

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

/** Puntos de daño que ha recibido el barco de un jugador. */
export const damageTaken = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<number> =>
  Number((await ctx.store.hGet(keys.damage(day), userId)) ?? 0);

/** Vida que le queda al barco de un jugador. */
export const hpOf = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<number> => hpLeft(await damageTaken(ctx, day, userId));

const shotField = (userId: string, slot: number): string => `s:${userId}:${slot}`;
const spyField = (userId: string, slot: number): string => `y:${userId}:${slot}`;

export type ShotStock = {
  /** Disparos que tiene guardados ahora. */
  stored: number;
  /** Cuándo llega el próximo; null si ya tiene el máximo. */
  nextAt: number | null;
};

/**
 * Disparos guardados. Cada 20 minutos desde que el jugador entró se carga uno, hasta 3, y empieza con los 3.
 * Cada hueco de 20 min se gasta una sola vez, así que no hace falta ningún contador que se pueda pisar.
 */
export const shotStock = async (
  ctx: Ctx,
  day: string,
  player: PlayerRecord
): Promise<ShotStock> => {
  if (ctx.unlimited === true) return { stored: MAX_SHOTS, nextAt: null };
  const now = ctx.now();
  const spent = await ctx.store.hGetAll(keys.cooldowns(day));
  const slots = usableShotSlots(shotSlotAt(player.joinedAt, now));
  const stored = slots.filter((slot) => spent[shotField(player.userId, slot)] === undefined).length;
  return {
    stored,
    nextAt: stored >= MAX_SHOTS ? null : nextShotSlotAt(player.joinedAt, now),
  };
};

/**
 * Gasta un disparo guardado de forma atómica (el más antiguo, para que no caduque). Si no queda ninguno lanza
 * `cooldown`. Devuelve una función para devolverlo si luego la jugada resulta inválida.
 */
export const reserveShot = async (
  ctx: Ctx,
  day: string,
  player: PlayerRecord
): Promise<() => Promise<void>> => {
  if (ctx.unlimited === true) return async () => undefined;
  const now = ctx.now();
  for (const slot of usableShotSlots(shotSlotAt(player.joinedAt, now))) {
    const field = shotField(player.userId, slot);
    if ((await ctx.store.hSetNX(keys.cooldowns(day), field, String(now))) === 1) {
      return async () => {
        await ctx.store.hDel(keys.cooldowns(day), [field]);
      };
    }
  }
  throw new GameError('cooldown', 'No te quedan disparos', {
    nextActionAt: nextShotSlotAt(player.joinedAt, now),
  });
};

/** ¿Puede el espía escanear en la hora actual? */
export const isSpyReady = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<boolean> =>
  ctx.unlimited === true ||
  (await ctx.store.hGet(keys.cooldowns(day), spyField(userId, hourSlot(ctx.now())))) ===
    undefined;

/**
 * Reserva de forma atómica el escaneo de esta hora. Si ya se usó lanza `cooldown`.
 * Devuelve una función para devolverlo si luego la jugada resulta inválida.
 */
export const reserveSpy = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<() => Promise<void>> => {
  if (ctx.unlimited === true) return async () => undefined;
  const field = spyField(userId, hourSlot(ctx.now()));
  const reserved = await ctx.store.hSetNX(
    keys.cooldowns(day),
    field,
    String(ctx.now())
  );
  if (reserved === 0) {
    throw new GameError('cooldown', 'Ya usaste tu escaneo de esta hora', {
      nextActionAt: nextSlotAt(ctx.now()),
    });
  }
  return async () => {
    await ctx.store.hDel(keys.cooldowns(day), [field]);
  };
};
