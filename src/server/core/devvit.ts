// Contexto real: Redis de Devvit, reloj del sistema y azar.
import { redis } from '@devvit/web/server';
import type { Ctx } from './context.ts';

const TEST_MODE = true;

export const liveCtx = (): Ctx => ({
  store: redis,
  now: () => Date.now(),
  random: () => Math.random(),
  // FASE DE PRUEBAS: quitar estas dos líneas (o poner false/0) antes de entregar.
  unlimited: TEST_MODE,
  ghosts: TEST_MODE ? 6 : 0,
});
