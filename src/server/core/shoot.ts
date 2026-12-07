// Disparar (barco a flote): agua o impacto, bonus de área, hundimientos y anuncio.
import {
  isSunk,
  requirePlayer,
  reserveShot,
} from './actions.ts';
import { getBattle, getBonus, scoreFor, sizeOf } from './battle.ts';
import { finalizeBattle, type BattleSummary } from './close.ts';
import { GameError, type Ctx } from './context.ts';
import { getPlayer, type PlayerRecord } from './join.ts';
import { keys } from './keys.ts';
import { parseScan } from './spy.ts';
import {
  hpLeft,
  isDamage,
  MAX_DAMAGE,
  MIN_DAMAGE,
  nextShotSlotAt,
} from '../../shared/rules.ts';
import { areaCells, cellKey, inBounds, type Cell } from '../../shared/sea.ts';
import { isTotalVictory, otherSide, type Side } from '../../shared/victory.ts';

/** Lo que se guarda por casilla disparada y ve todo el mundo. */
export type ShotRecord = {
  r: 'w' | 'h';
  /** Quién disparó. */
  by: string;
  byName: string;
  at: number;
  /** Solo en impactos: el barco hundido. */
  u?: string;
  un?: string;
  n?: string;
};

export type SunkShip = {
  userId: string;
  username: string;
  shipName: string;
  cell: Cell;
};

export type ShotCell = {
  cell: Cell;
  result: 'water' | 'hit';
  /** Daño del impacto (solo en impactos). */
  damage?: number;
  /** Vida que le queda al barco tras el impacto; 0 si se hundió (solo en impactos). */
  hp?: number;
};

export type ShootResult = {
  cells: ShotCell[];
  /** Casillas del área que ya estaban disparadas y se ignoraron. */
  skipped: number;
  sunk: SunkShip[];
  nextActionAt: number;
  /** Si este disparo ganó la batalla al hundir el 100 % de la flota rival. */
  totalVictory: BattleSummary | null;
};

export const parseShot = (raw: string): ShotRecord | null => {
  try {
    const parsed: ShotRecord = JSON.parse(raw);
    return parsed;
  } catch {
    return null;
  }
};

/** Hunde un barco una sola vez y reparte el crédito al artillero y, si procede, al espía. */
const sinkShip = async (
  ctx: Ctx,
  day: string,
  target: Side,
  victimId: string,
  shooter: PlayerRecord,
  cell: Cell
): Promise<boolean> => {
  const now = ctx.now();
  const first = await ctx.store.hSetNX(keys.sunk(day), victimId, String(now));
  if (first === 0) return false;

  const sunkField = target === 'A' ? 'sunkA' : 'sunkB';
  const lastField = target === 'A' ? 'lastSinkA' : 'lastSinkB';
  await ctx.store.hIncrBy(keys.battle(day), sunkField, 1);
  await ctx.store.hSet(keys.battle(day), { [lastField]: String(now) });

  await ctx.store.hIncrBy(keys.player(day, shooter.userId), 'sinks', 1);
  await ctx.store.zIncrBy(keys.board(day, 'gunners'), shooter.userId, 1);

  // Premio al espía: la revelación de esa casilla era de este barco y aún no se había premiado.
  const rawScan = await ctx.store.hGet(keys.scans(day, target), cellKey(cell));
  const scan = rawScan ? parseScan(rawScan) : null;
  if (scan && scan.u === victimId && scan.by && !scan.credited) {
    await ctx.store.hSet(keys.scans(day, target), {
      [cellKey(cell)]: JSON.stringify({ ...scan, credited: true }),
    });
    await ctx.store.hIncrBy(keys.player(day, scan.by), 'spySinks', 1);
    await ctx.store.zIncrBy(keys.board(day, 'spies'), scan.by, 1);
  }
  return true;
};

export const shoot = async (
  ctx: Ctx,
  input: { day: string; userId: string; cell: Cell; damage: number }
): Promise<ShootResult> => {
  const { day, userId, cell, damage } = input;
  if (!isDamage(damage)) {
    throw new GameError('invalid', `El daño debe ser un entero de ${MIN_DAMAGE} a ${MAX_DAMAGE}`);
  }
  const { battle, player } = await requirePlayer(ctx, day, userId);

  if (await isSunk(ctx, day, userId)) {
    throw new GameError('ship_sunk', 'Tu barco está hundido: ahora eres espía');
  }

  const target = otherSide(player.side);
  const size = sizeOf(battle, target);
  if (!inBounds(cell, size)) {
    throw new GameError('out_of_bounds', 'Esa casilla no está en el mar');
  }

  const release = await reserveShot(ctx, day, player);
  const bonus = await getBonus(ctx, battle);
  const shape = (player.side === 'A' ? bonus.A : bonus.B).shot;

  const now = ctx.now();
  const results: ShotCell[] = [];
  const sunk: SunkShip[] = [];
  let skipped = 0;

  for (const area of areaCells(cell, shape, size)) {
    const key = cellKey(area);
    const occupant = await ctx.store.hGet(keys.occupancy(day, target), key);
    const victim = occupant ? await getPlayer(ctx, day, occupant) : null;

    if (victim) {
      // Los restos de un barco ya hundido no se vuelven a disparar.
      if (await isSunk(ctx, day, victim.userId)) {
        skipped++;
        continue;
      }
      // El daño se suma de forma atómica: dos disparos a la vez no se pisan.
      const total = await ctx.store.hIncrBy(keys.damage(day), victim.userId, damage);
      const left = hpLeft(total);
      const dealt = Math.min(damage, hpLeft(total - damage));
      const record: ShotRecord = {
        r: 'h',
        by: userId,
        byName: player.username,
        at: now,
        u: victim.userId,
        un: victim.username,
        n: victim.shipName,
      };
      await ctx.store.hSet(keys.shots(day, target), { [key]: JSON.stringify(record) });
      await ctx.store.hIncrBy(keys.player(day, userId), 'damage', dealt);
      results.push({ cell: area, result: 'hit', damage, hp: left });

      if (left === 0 && (await sinkShip(ctx, day, target, victim.userId, player, area))) {
        sunk.push({
          userId: victim.userId,
          username: victim.username,
          shipName: victim.shipName,
          cell: area,
        });
      }
      continue;
    }

    // El agua se dispara una sola vez.
    const record: ShotRecord = { r: 'w', by: userId, byName: player.username, at: now };
    const claimed = await ctx.store.hSetNX(keys.shots(day, target), key, JSON.stringify(record));
    if (claimed === 0) {
      skipped++;
      continue;
    }
    results.push({ cell: area, result: 'water' });
  }

  if (results.length === 0) {
    await release();
    throw new GameError('already_shot', 'Ya se disparó a esa zona');
  }

  let totalVictory: BattleSummary | null = null;
  if (sunk.length > 0) {
    const fresh = (await getBattle(ctx, day)) ?? battle;
    if (isTotalVictory(scoreFor(fresh, player.side))) {
      totalVictory = await finalizeBattle(ctx, day);
    }
  }

  return {
    cells: results,
    skipped,
    sunk,
    nextActionAt: nextShotSlotAt(player.joinedAt, now),
    totalVictory,
  };
};
