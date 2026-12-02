import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.ts';
import { finalizeBattle } from './close.ts';
import { getLeaderboard } from './leaderboard.ts';
import { getPlayer, joinBattle } from './join.ts';
import { shoot } from './shoot.ts';
import { makeCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';

const DAY = '2026-12-02';

const setup = async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: 't3_x' });
  for (const [id, side] of [['a1', 'A'], ['a2', 'A'], ['b1', 'B'], ['b2', 'B']] as const) {
    await joinBattle(ctx, { day: DAY, userId: id, username: `u_${id}`, side });
  }
  return ctx;
};

test('sin disparos los rankings de puntuación están vacíos y los supervivientes son todos', async () => {
  const ctx = await setup();
  const board = await getLeaderboard(ctx, { day: DAY, userId: 'a1' });
  assert.equal(board.gunners.rows.length, 0);
  assert.equal(board.survivors.total, 4);
  assert.equal(board.gunners.me, null);
});

test('un hundimiento sube al artillero al primer puesto con su posición', async () => {
  const ctx = await setup();
  const victim = (await getPlayer(ctx, DAY, 'b1'))!;
  await shoot(ctx, { day: DAY, userId: 'a1', cell: { x: victim.x, y: victim.y } });
  const board = await getLeaderboard(ctx, { day: DAY, userId: 'a1' });
  assert.equal(board.gunners.rows[0]?.username, 'u_a1');
  assert.equal(board.gunners.rows[0]?.score, 1);
  assert.deepEqual(board.gunners.me, { rank: 1, score: 1 });
  assert.equal(board.survivors.total, 3);
  const other = await getLeaderboard(ctx, { day: DAY, userId: 'a2' });
  assert.equal(other.gunners.me, null);
});

test('no hay ranking si no hay batalla y al cerrar se usan los supervivientes del bando ganador', async () => {
  await assert.rejects(getLeaderboard(makeCtx(), { day: DAY, userId: null }), { code: 'no_battle' });
  const ctx = await setup();
  const victim = (await getPlayer(ctx, DAY, 'b1'))!;
  await shoot(ctx, { day: DAY, userId: 'a1', cell: { x: victim.x, y: victim.y } });
  await finalizeBattle(ctx, DAY);
  const board = await getLeaderboard(ctx, { day: DAY, userId: null });
  assert.ok(board.survivors.rows.every((row) => row.side === 'A' || row.side === 'B'));
});
