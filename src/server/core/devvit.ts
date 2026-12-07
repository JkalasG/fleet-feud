// Contexto real: Redis de Devvit, reloj del sistema y azar.
import { redis } from '@devvit/web/server';
import type { Ctx } from './context.ts';

// Pon UNLIMITED en true solo para probar sin esperas (disparos, espía y movimiento sin límite).
const UNLIMITED = false;
// Fantasmas por bando: mantienen los dos mares con vida mientras entran jugadores reales.
// Disparan cada hora con los límites normales. Pon 0 para desactivarlos.
const GHOSTS_PER_SIDE = 6;

export const liveCtx = (): Ctx => ({
  store: redis,
  now: () => Date.now(),
  random: () => Math.random(),
  unlimited: UNLIMITED,
  ghosts: GHOSTS_PER_SIDE,
});
