// Contexto real: Redis de Devvit, reloj del sistema y azar.
import { redis } from '@devvit/web/server';
import type { Ctx } from './context.ts';

export const liveCtx = (): Ctx => ({
  store: redis,
  now: () => Date.now(),
  random: () => Math.random(),
});
