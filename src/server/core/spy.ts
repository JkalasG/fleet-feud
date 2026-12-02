// Espiar (barco hundido): revelar una zona del mar enemigo y avisar a los barcos localizados.
import { isSunk, requirePlayer, reserveAction } from './actions.ts';
import { getBonus, sizeOf } from './battle.ts';
import { GameError, nextSlotAt, type Ctx } from './context.ts';
import { getPlayer } from './join.ts';
import { keys } from './keys.ts';
import { areaCells, cellKey, inBounds, type Cell } from '../../shared/sea.ts';
import { otherSide } from '../../shared/victory.ts';

/** Lo que se guarda por casilla revelada. */
export type ScanRecord = {
  /** Barco que había al revelar, o '' si la casilla estaba vacía. */
  u: string;
  at: number;
  /** Espía que reveló la casilla. */
  by: string;
  /** Si ya se premió al espía porque ese barco acabó hundido. */
  credited?: boolean;
};

export type SpiedShip = {
  cell: Cell;
  userId: string;
  username: string;
  shipName: string;
  at: number;
};

export type SpyResult = {
  /** Casillas que se escanearon (las ya disparadas se omiten). */
  scanned: Cell[];
  /** Barcos a flote encontrados; quedan marcados "Spotted HH:MM" para todo el equipo. */
  spotted: SpiedShip[];
  nextActionAt: number;
};

export const parseScan = (raw: string): ScanRecord | null => {
  try {
    const parsed: ScanRecord = JSON.parse(raw);
    return parsed;
  } catch {
    return null;
  }
};

export const spy = async (
  ctx: Ctx,
  input: { day: string; userId: string; cell: Cell }
): Promise<SpyResult> => {
  const { day, userId, cell } = input;
  const { battle, player } = await requirePlayer(ctx, day, userId);

  if (!(await isSunk(ctx, day, userId))) {
    throw new GameError('not_sunk', 'Solo los barcos hundidos pueden espiar');
  }

  const target = otherSide(player.side);
  const size = sizeOf(battle, target);
  if (!inBounds(cell, size)) {
    throw new GameError('out_of_bounds', 'Esa casilla no está en el mar');
  }

  await reserveAction(ctx, day, userId, 'spy');
  const bonus = await getBonus(ctx, battle);
  const shape = (player.side === 'A' ? bonus.A : bonus.B).spy;

  const now = ctx.now();
  const scanned: Cell[] = [];
  const spotted: SpiedShip[] = [];

  for (const area of areaCells(cell, shape, size)) {
    const key = cellKey(area);
    // Una casilla ya disparada no aporta nada nuevo y no debe perder su resultado.
    if ((await ctx.store.hGet(keys.shots(day, target), key)) !== undefined) {
      continue;
    }

    const occupant = await ctx.store.hGet(keys.occupancy(day, target), key);
    const victim =
      occupant && !(await isSunk(ctx, day, occupant))
        ? await getPlayer(ctx, day, occupant)
        : null;

    const record: ScanRecord = {
      u: victim ? victim.userId : '',
      at: now,
      by: userId,
    };
    await ctx.store.hSet(keys.scans(day, target), {
      [key]: JSON.stringify(record),
    });
    scanned.push(area);

    if (victim) {
      // Aviso "te han localizado": solo lo verá el dueño si entra al juego.
      await ctx.store.hSet(keys.spotted(day), {
        [victim.userId]: JSON.stringify({ at: now, cell: key }),
      });
      spotted.push({
        cell: area,
        userId: victim.userId,
        username: victim.username,
        shipName: victim.shipName,
        at: now,
      });
    }
  }

  return { scanned, spotted, nextActionAt: nextSlotAt(now) };
};
