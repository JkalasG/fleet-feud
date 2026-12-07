// Unirse a un bando: voto, barco persistente y colocación al azar en una casilla libre.
import { endOfDay, GameError, type Ctx } from './context.ts';
import { getBattle, sizeOf, type BattleRecord } from './battle.ts';
import { keys } from './keys.ts';
import { getOrCreateShip, type ShipRecord } from './ships.ts';
import { cellKey, MIN_SEA_SIZE, seaSizeFor, type Cell } from '../../shared/sea.ts';
import type { Side } from '../../shared/victory.ts';

export type PlayerRecord = {
  userId: string;
  username: string;
  side: Side;
  shipName: string;
  x: number;
  y: number;
  sinks: number;
  spySinks: number;
  /** Puntos de daño que ha causado con sus disparos. */
  damage: number;
  joinedAt: number;
};

export const isSide = (value: unknown): value is Side =>
  value === 'A' || value === 'B';

export const parsePlayer = (
  userId: string,
  raw: Record<string, string>
): PlayerRecord | null => {
  if (!isSide(raw.side)) return null;
  return {
    userId,
    username: raw.username ?? '',
    side: raw.side,
    shipName: raw.shipName ?? '',
    x: Number(raw.x ?? 0),
    y: Number(raw.y ?? 0),
    sinks: Number(raw.sinks ?? 0),
    spySinks: Number(raw.spySinks ?? 0),
    damage: Number(raw.damage ?? 0),
    joinedAt: Number(raw.joinedAt ?? 0),
  };
};

export const getPlayer = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<PlayerRecord | null> =>
  parsePlayer(userId, await ctx.store.hGetAll(keys.player(day, userId)));

export const isBanned = async (ctx: Ctx, userId: string): Promise<boolean> =>
  (await ctx.store.hGet(keys.banned, userId)) !== undefined;

/** Una casilla se puede ocupar si nadie la ha disparado ni revelado todavía. */
export const isCellUntouched = async (
  ctx: Ctx,
  day: string,
  sea: Side,
  cell: Cell
): Promise<boolean> => {
  const key = cellKey(cell);
  const [shot, scan] = await Promise.all([
    ctx.store.hGet(keys.shots(day, sea), key),
    ctx.store.hGet(keys.scans(day, sea), key),
  ]);
  return shot === undefined && scan === undefined;
};

/** Reserva de forma atómica una casilla libre al azar y devuelve su posición. */
const placeShip = async (
  ctx: Ctx,
  day: string,
  sea: Side,
  userId: string,
  size: number
): Promise<Cell> => {
  const tryCell = async (cell: Cell): Promise<boolean> => {
    if (!(await isCellUntouched(ctx, day, sea, cell))) return false;
    return (
      (await ctx.store.hSetNX(keys.occupancy(day, sea), cellKey(cell), userId)) ===
      1
    );
  };

  for (let attempt = 0; attempt < 200; attempt++) {
    const cell = {
      x: Math.floor(ctx.random() * size),
      y: Math.floor(ctx.random() * size),
    };
    if (await tryCell(cell)) return cell;
  }
  // Mar muy lleno: recorrido completo desde un punto de partida al azar.
  const total = size * size;
  const start = Math.floor(ctx.random() * total);
  for (let i = 0; i < total; i++) {
    const n = (start + i) % total;
    const cell = { x: n % size, y: Math.floor(n / size) };
    if (await tryCell(cell)) return cell;
  }
  throw new GameError('invalid', 'No hay casillas libres en el mar');
};

/** El mar solo crece (15×15 hasta 15 barcos y luego un lado más por barco) y nunca mueve a nadie. */
const growSea = async (
  ctx: Ctx,
  day: string,
  side: Side,
  count: number
): Promise<void> => {
  const field = side === 'A' ? 'sizeA' : 'sizeB';
  const wanted = seaSizeFor(count);
  const current = Number((await ctx.store.hGet(keys.battle(day), field)) ?? MIN_SEA_SIZE);
  if (wanted > current) {
    await ctx.store.hSet(keys.battle(day), { [field]: String(wanted) });
  }
  // Si otro jugador subió el contador a la vez, se vuelve a comprobar con el valor actual.
  const latest = Number(
    (await ctx.store.hGet(keys.battle(day), side === 'A' ? 'countA' : 'countB')) ??
      count
  );
  const after = Number((await ctx.store.hGet(keys.battle(day), field)) ?? MIN_SEA_SIZE);
  if (seaSizeFor(latest) > after) {
    await ctx.store.hSet(keys.battle(day), {
      [field]: String(seaSizeFor(latest)),
    });
  }
};

export type JoinResult = {
  alreadyJoined: boolean;
  side: Side;
  cell: Cell;
  ship: ShipRecord;
  battle: BattleRecord;
};

export const joinBattle = async (
  ctx: Ctx,
  input: { day: string; userId: string; username: string; side: Side }
): Promise<JoinResult> => {
  const { day, userId, username, side } = input;

  const battle = await getBattle(ctx, day);
  if (!battle) throw new GameError('no_battle', 'No hay batalla hoy');
  if (await isBanned(ctx, userId)) {
    throw new GameError('banned', 'Estás excluido del juego');
  }

  const existing = await getPlayer(ctx, day, userId);
  if (existing) {
    const ship = await getOrCreateShip(ctx, userId, username);
    return {
      alreadyJoined: true,
      side: existing.side,
      cell: { x: existing.x, y: existing.y },
      ship,
      battle,
    };
  }

  if (battle.status !== 'open' || ctx.now() >= endOfDay(day)) {
    throw new GameError('battle_closed', 'La batalla ya terminó');
  }

  // Reserva atómica: si dos peticiones del mismo jugador llegan a la vez, solo una continúa.
  const reserved = await ctx.store.hSetNX(keys.players(day), userId, side);
  if (reserved === 0) {
    // Otra petición del mismo jugador va por delante: se devuelve su bando.
    const current = await getPlayer(ctx, day, userId);
    const ship = await getOrCreateShip(ctx, userId, username);
    const taken = await ctx.store.hGet(keys.players(day), userId);
    return {
      alreadyJoined: true,
      side: current?.side ?? (isSide(taken) ? taken : side),
      cell: current ? { x: current.x, y: current.y } : { x: 0, y: 0 },
      ship,
      battle,
    };
  }

  const ship = await getOrCreateShip(ctx, userId, username);
  const countField = side === 'A' ? 'countA' : 'countB';
  const count = await ctx.store.hIncrBy(keys.battle(day), countField, 1);
  await growSea(ctx, day, side, count);

  const fresh = (await getBattle(ctx, day)) ?? battle;
  const cell = await placeShip(ctx, day, side, userId, sizeOf(fresh, side));

  await ctx.store.hSet(keys.player(day, userId), {
    username,
    side,
    shipName: ship.name,
    x: String(cell.x),
    y: String(cell.y),
    sinks: '0',
    spySinks: '0',
    damage: '0',
    joinedAt: String(ctx.now()),
  });

  return { alreadyJoined: false, side, cell, ship, battle: fresh };
};
