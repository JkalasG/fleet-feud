// Ayudas para las pruebas: contexto con reloj y azar controlados.
import type { Ctx } from './context.ts';
import { getPlayer } from './join.ts';
import { keys } from './keys.ts';
import { createMemoryStore } from './memoryStore.ts';
import { shoot as realShoot, type ShootResult } from './shoot.ts';
import { MAX_DAMAGE, MAX_HP } from '../../shared/rules.ts';
import { cellKey, type Cell } from '../../shared/sea.ts';
import { otherSide } from '../../shared/victory.ts';

export const T0 = Date.parse('2026-12-02T10:30:00Z');

export type TestCtx = Ctx & { clock: { now: number } };

/** Azar determinista (mulberry32) para que los tests no sean aleatorios. */
export const seededRandom = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const makeCtx = (seed = 1, start = T0): TestCtx => {
  const clock = { now: start };
  return {
    store: createMemoryStore(),
    now: () => clock.now,
    random: seededRandom(seed),
    clock,
  };
};

/**
 * Dispara con el daño máximo salvo que se indique otro: casi ningún test comprueba cuánto daño hace
 * el disparo, solo qué pasa con la casilla.
 */
export const shoot = (
  ctx: Ctx,
  input: { day: string; userId: string; cell: Cell; damage?: number }
): Promise<ShootResult> => realShoot(ctx, { damage: MAX_DAMAGE, ...input });

/** Deja a un barco con `left` puntos de vida, para que el siguiente impacto lo hunda sin repetir disparos. */
export const weaken = async (ctx: Ctx, day: string, userId: string, left = 1): Promise<void> => {
  await ctx.store.hSet(keys.damage(day), { [userId]: String(MAX_HP - left) });
};

/** Hunde al barco que haya en la casilla: lo deja con 1 de vida y dispara. */
export const sink = async (
  ctx: Ctx,
  input: { day: string; userId: string; cell: Cell }
): Promise<ShootResult> => {
  const shooter = await getPlayer(ctx, input.day, input.userId);
  if (shooter) {
    const occupant = await ctx.store.hGet(
      keys.occupancy(input.day, otherSide(shooter.side)),
      cellKey(input.cell)
    );
    if (occupant) await weaken(ctx, input.day, occupant);
  }
  return shoot(ctx, input);
};
