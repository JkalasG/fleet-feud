// Mover el barco (defensa): una vez al día, a una casilla libre y no disparada de tu mar.
import { isSunk, requirePlayer } from './actions.ts';
import { sizeOf } from './battle.ts';
import { GameError, type Ctx } from './context.ts';
import { keys } from './keys.ts';
import { parseShot, type ShotRecord } from './shoot.ts';
import { cellKey, inBounds, type Cell } from '../../shared/sea.ts';

export type MoveResult = { from: Cell; to: Cell };

export const move = async (
  ctx: Ctx,
  input: { day: string; userId: string; cell: Cell }
): Promise<MoveResult> => {
  const { day, userId, cell } = input;
  const { battle, player } = await requirePlayer(ctx, day, userId);

  if (await isSunk(ctx, day, userId)) {
    throw new GameError('ship_sunk', 'Un barco hundido no se puede mover');
  }
  if (!inBounds(cell, sizeOf(battle, player.side))) {
    throw new GameError('out_of_bounds', 'Esa casilla no está en el mar');
  }

  const from = { x: player.x, y: player.y };
  const sea = player.side;
  const toKey = cellKey(cell);
  const fromKey = cellKey(from);
  if (toKey === fromKey) {
    throw new GameError('cell_taken', 'Tu barco ya está en esa casilla');
  }
  if ((await ctx.store.hGet(keys.shots(day, sea), toKey)) !== undefined) {
    throw new GameError('cell_shot', 'Esa casilla ya fue disparada');
  }

  // Un solo movimiento al día, reservado de forma atómica.
  const allowed = ctx.unlimited
    ? 1
    : await ctx.store.hSetNX(keys.moved(day), userId, String(ctx.now()));
  if (allowed === 0) {
    throw new GameError('already_moved', 'Ya moviste tu barco hoy');
  }

  // Reserva de la casilla nueva; si alguien llegó antes, no se gasta el movimiento.
  const claimed = await ctx.store.hSetNX(keys.occupancy(day, sea), toKey, userId);
  if (claimed === 0) {
    await ctx.store.hDel(keys.moved(day), [userId]);
    throw new GameError('cell_taken', 'Esa casilla está ocupada');
  }

  // Un disparo pudo caer justo mientras se reservaba: se deshace y se devuelve el movimiento.
  if ((await ctx.store.hGet(keys.shots(day, sea), toKey)) !== undefined) {
    await ctx.store.hDel(keys.occupancy(day, sea), [toKey]);
    await ctx.store.hDel(keys.moved(day), [userId]);
    throw new GameError('cell_shot', 'Esa casilla ya fue disparada');
  }

  await ctx.store.hDel(keys.occupancy(day, sea), [fromKey]);
  await ctx.store.hSet(keys.player(day, userId), {
    x: String(cell.x),
    y: String(cell.y),
  });
  // Si el enemigo ya había tocado este barco, esa marca deja de ser cierta: la casilla vieja pasa a ser agua.
  const oldShot = await ctx.store.hGet(keys.shots(day, sea), fromKey);
  const parsed = oldShot ? parseShot(oldShot) : null;
  if (parsed && parsed.r === 'h') {
    const water: ShotRecord = { r: 'w', by: parsed.by, byName: parsed.byName, at: parsed.at };
    await ctx.store.hSet(keys.shots(day, sea), { [fromKey]: JSON.stringify(water) });
  }
  // Ha reaccionado: el aviso de "te han localizado" desaparece. Las marcas del enemigo
  // se quedan en el sitio antiguo, pero ya no son ciertas.
  await ctx.store.hDel(keys.spotted(day), [userId]);

  return { from, to: cell };
};
