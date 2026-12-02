// Simulación de un día completo con fantasmas: comprueba que todo el ciclo funciona de punta a punta.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBattle, getBattle, refreshBonus } from './battle.ts';
import { finalizeBattle } from './close.ts';
import { dayOf, HOUR_MS } from './context.ts';
import { ghostsShoot, spawnGhosts } from './ghosts.ts';
import { makeCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';

test('un día completo con 2x10 fantasmas termina sin errores y con un resultado coherente', async () => {
  const ctx = makeCtx(7, Date.parse('2026-12-02T00:05:00Z'));
  const day = dayOf(ctx.now());
  const poll = POLLS[0];
  assert.ok(poll);
  await createBattle(ctx, { day, poll, postId: 't3_sim' });
  await spawnGhosts(ctx, day, 10);

  for (let hour = 0; hour < 23; hour += 1) {
    ctx.clock.now += HOUR_MS;
    const battle = await getBattle(ctx, day);
    if (battle?.status !== 'open') break;
    await refreshBonus(ctx, battle);
    await ghostsShoot(ctx, day);
  }

  const summary = await finalizeBattle(ctx, day);
  console.log(
    `Simulación: A ${summary.percentA}% · B ${summary.percentB}% · ganador ${summary.outcome}`
  );
  assert.ok(['A', 'B', 'draw'].includes(summary.outcome));
  assert.ok(summary.percentA >= 0 && summary.percentA <= 100);
});
