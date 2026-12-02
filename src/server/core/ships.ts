// Barco persistente de cada usuario: nombre, piezas, XP y racha. Vive entre batallas.
import { GameError, type Ctx } from './context.ts';
import { rankForXp } from '../../shared/progression.ts';
import { keys } from './keys.ts';
import {
  checkShipName,
  defaultShipName,
  DEFAULT_LOOK,
  isLookUnlocked,
  MAX_SHIP_NAME,
  type ShipLook,
} from '../../shared/ship.ts';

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

export type ShipUpdate = { name: string; look: ShipLook };

/**
 * Cambia el nombre y las piezas del barco. Solo se admiten piezas que existen y que el
 * rango del jugador ya desbloqueó. Si el jugador está en una batalla, el nombre
 * se actualiza también allí para que los demás lo vean ya.
 */
export const updateShip = async (
  ctx: Ctx,
  input: { userId: string; username: string; day: string | null; update: unknown }
): Promise<ShipRecord> => {
  const { userId, username, day } = input;
  const update = parseShipUpdate(input.update);
  const current = await getOrCreateShip(ctx, userId, username);
  if (!isLookUnlocked(update.look, rankForXp(current.xp).level)) {
    throw new GameError('invalid', 'Pieza no disponible todavía');
  }
  await ctx.store.hSet(keys.ship(userId), {
    name: update.name,
    hull: update.look.hull,
    color: update.look.color,
    sail: update.look.sail,
    flag: update.look.flag,
  });
  if (day && (await ctx.store.hGet(keys.player(day, userId), 'side'))) {
    await ctx.store.hSet(keys.player(day, userId), { shipName: update.name });
  }
  const ship = await getShip(ctx, userId);
  if (!ship) throw new Error(`Falta el barco de ${userId}`);
  return ship;
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const parseShipUpdate = (raw: unknown): ShipUpdate => {
  if (typeof raw !== 'object' || raw === null) {
    throw new GameError('invalid', 'Datos de barco no válidos');
  }
  const body: Record<string, unknown> = { ...raw };
  const checked = checkShipName(text(body.name));
  if (!checked.ok) {
    const messages = {
      empty: 'Ponle un nombre a tu barco',
      too_long: `Máximo ${MAX_SHIP_NAME} caracteres`,
      not_allowed: "That name isn't allowed",
    };
    throw new GameError('invalid', messages[checked.reason]);
  }
  const lookRaw: Record<string, unknown> =
    typeof body.look === 'object' && body.look !== null ? { ...body.look } : {};
  const look: ShipLook = {
    hull: text(lookRaw.hull),
    color: text(lookRaw.color),
    sail: text(lookRaw.sail),
    flag: text(lookRaw.flag),
  };
  return { name: checked.name, look };
};
