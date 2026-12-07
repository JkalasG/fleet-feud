import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBattle,
  getBattle,
  getBonus,
  refreshBonus,
  scoreFor,
} from './battle.ts';
import { HOUR_MS } from './context.ts';
import { makeCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';
import { MIN_SEA_SIZE } from '../../shared/sea.ts';

const poll = POLLS[0]!;

test('crear la batalla guarda la encuesta y queda abierta', async () => {
  const ctx = makeCtx();
  const battle = await createBattle(ctx, {
    day: '2026-12-02',
    poll,
    postId: 't3_abc',
  });
  assert.equal(battle.status, 'open');
  assert.equal(battle.question, poll.question);
  assert.equal(battle.countA, 0);
  assert.equal(battle.sizeA, MIN_SEA_SIZE);
  assert.equal(battle.winner, '');
  assert.equal(await ctx.store.get('ff:current'), '2026-12-02');
  assert.equal(await ctx.store.get('ff:post:t3_abc'), '2026-12-02');
});

test('crear dos veces el mismo día no la pisa', async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: '2026-12-02', poll, postId: 't3_a' });
  await ctx.store.hIncrBy('ff:b:2026-12-02', 'countA', 3);
  const again = await createBattle(ctx, {
    day: '2026-12-02',
    poll: POLLS[1]!,
    postId: 't3_b',
  });
  assert.equal(again.countA, 3);
  assert.equal(again.pollId, poll.id);
  assert.equal(again.postId, 't3_a');
});

test('una batalla inexistente devuelve null', async () => {
  const ctx = makeCtx();
  assert.equal(await getBattle(ctx, '2026-01-01'), null);
});

test('marcador: porcentaje hundido de cada bando', async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: '2026-12-02', poll, postId: '' });
  await ctx.store.hSet('ff:b:2026-12-02', {
    countA: '100',
    countB: '20',
    sunkA: '50',
    sunkB: '15',
    lastSinkA: '1000',
    lastSinkB: '2000',
  });
  const battle = (await getBattle(ctx, '2026-12-02'))!;
  // A hunde barcos de B (20 en total): 15 hundidos.
  assert.deepEqual(scoreFor(battle, 'A'), {
    enemyTotal: 20,
    sunkEnemy: 15,
    reachedAt: 2000,
  });
  assert.deepEqual(scoreFor(battle, 'B'), {
    enemyTotal: 100,
    sunkEnemy: 50,
    reachedAt: 1000,
  });
});

test('el bonus no cambia dentro de la hora y se recalcula en la siguiente', async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: '2026-12-02', poll, postId: '' });
  await ctx.store.hSet('ff:b:2026-12-02', { countA: '100', countB: '10' });
  let battle = (await getBattle(ctx, '2026-12-02'))!;

  const first = await getBonus(ctx, battle);
  assert.equal(first.A.shot, 'single');
  assert.equal(first.B.shot, 'diamond13'); // R = 10 → máximo

  // Entra mucha gente al bando pequeño dentro de la misma hora.
  await ctx.store.hSet('ff:b:2026-12-02', { countB: '90' });
  battle = (await getBattle(ctx, '2026-12-02'))!;
  const sameHour = await getBonus(ctx, battle);
  assert.equal(sameHour.B.shot, 'diamond13');

  // Pasa la hora: se recalcula (R ≈ 1,1 → sin bonus).
  ctx.clock.now += HOUR_MS;
  const nextHour = await getBonus(ctx, battle);
  assert.equal(nextHour.B.shot, 'single');
});

test('refreshBonus guarda la franja actual', async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: '2026-12-02', poll, postId: '' });
  const battle = (await getBattle(ctx, '2026-12-02'))!;
  const snapshot = await refreshBonus(ctx, battle);
  assert.equal(snapshot.slot, Math.floor(ctx.now() / HOUR_MS));
});
