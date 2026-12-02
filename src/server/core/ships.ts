// Barco persistente de cada usuario: nombre, piezas, XP y racha. Vive entre batallas.
import type { Ctx } from './context.ts';
import { keys } from './keys.ts';
import { defaultShipName, DEFAULT_LOOK, type ShipLook } from '../../shared/ship.ts';

export type ShipRecord = {
  userId: string;
  username: string;
  name: string;
  look: ShipLook;
  xp: number;
  /** Días seguidos jugados hasta el último día jugado. */
  streak: number;
  /** Último día 'YYYY-MM-DD' en que se cerró una batalla con este barco. */
  lastDay: string;
  /** Batallas jugadas y ganadas. */
  played: number;
  wins: number;
};

const num = (value: string | undefined): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const parseShip = (
  userId: string,
  raw: Record<string, string>
): ShipRecord | null => {
  if (!raw.name) return null;
  return {
    userId,
    username: raw.username ?? '',
    name: raw.name,
    look: {
      hull: raw.hull ?? DEFAULT_LOOK.hull,
      color: raw.color ?? DEFAULT_LOOK.color,
      sail: raw.sail ?? DEFAULT_LOOK.sail,
      flag: raw.flag ?? DEFAULT_LOOK.flag,
    },
    xp: num(raw.xp),
    streak: num(raw.streak),
    lastDay: raw.lastDay ?? '',
    played: num(raw.played),
    wins: num(raw.wins),
  };
};

export const getShip = async (
  ctx: Ctx,
  userId: string
): Promise<ShipRecord | null> =>
  parseShip(userId, await ctx.store.hGetAll(keys.ship(userId)));

/** Devuelve el barco del usuario o crea uno por defecto la primera vez. */
export const getOrCreateShip = async (
  ctx: Ctx,
  userId: string,
  username: string
): Promise<ShipRecord> => {
  const created = await ctx.store.hSetNX(
    keys.ship(userId),
    'name',
    defaultShipName(username)
  );
  if (created === 1) {
    await ctx.store.hSet(keys.ship(userId), {
      username,
      hull: DEFAULT_LOOK.hull,
      color: DEFAULT_LOOK.color,
      sail: DEFAULT_LOOK.sail,
      flag: DEFAULT_LOOK.flag,
      xp: '0',
      streak: '0',
      lastDay: '',
      played: '0',
      wins: '0',
    });
  }
  const ship = await getShip(ctx, userId);
  if (!ship) throw new Error(`No se pudo crear el barco de ${userId}`);
  return ship;
};
