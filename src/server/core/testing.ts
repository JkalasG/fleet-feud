// Ayudas para las pruebas: contexto con reloj y azar controlados.
import type { Ctx } from './context.ts';
import { createMemoryStore } from './memoryStore.ts';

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
