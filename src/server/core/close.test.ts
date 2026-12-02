import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, getBattle } from './battle.ts';
import {
  buildSummary,
  finalComment,
  finalizeBattle,
  getPlayerResult,
} from './close.ts';
import { GameError } from './context.ts';
import { joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { getShip } from './ships.ts';
import { makeCtx, type TestCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';

const DAY = '2026-12-02';

const join = (ctx: TestCtx, id: string, side: 'A' | 'B') =>
  joinBattle(ctx, { day: DAY, userId: id, username: `u_${id}`, side });

/** 3 jugadores en A (a1..a3) y 2 en B (b1,b2). A hunde a b1; B no hunde a nadie. */
const scenario = async (): Promise<TestCtx> => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: 't3_x' });
  for (const id of ['a1', 'a2', 'a3']) await join(ctx, id, 'A');
  for (const id of ['b1', 'b2']) await join(ctx, id, 'B');

  await ctx.store.hSet(keys.battle(DAY), {
    sunkB: '1',
    lastSinkB: String(ctx.now()),
  });
  await ctx.store.hSet(keys.sunk(DAY), { b1: String(ctx.now()) });
  await ctx.store.hSet(keys.player(DAY, 'a1'), { sinks: '1' });
  await ctx.store.zIncrBy(keys.board(DAY, 'gunners'), 'a1', 1);
  return ctx;
};

test('gana el bando que hundió mayor porcentaje y cierra la batalla', async () => {
  const ctx = await scenario();
  const summary = await finalizeBattle(ctx, DAY);

  assert.equal(summary.outcome, 'A'); // A hundió 1/2 = 50 %, B 0/3
  assert.equal(summary.percentA, 50);
  assert.equal(summary.percentB, 0);
  const battle = await getBattle(ctx, DAY);
  assert.equal(battle?.status, 'closed');
  assert.equal(battle?.winner, 'A');
});

test('reparte la XP según las acciones de cada jugador', async () => {
  const ctx = await scenario();
  await finalizeBattle(ctx, DAY);

  const xp = async (id: string) => (await getPlayerResult(ctx, DAY, id))?.xp;
  assert.equal(await xp('a1'), 10 + 50 + 30 + 20); // participa, hunde, sobrevive, gana
  assert.equal(await xp('a2'), 10 + 30 + 20);
  assert.equal(await xp('b1'), 10); // hundido y perdedor
  assert.equal(await xp('b2'), 10 + 30); // sobrevive pero pierde

  assert.equal((await getShip(ctx, 'a1'))?.xp, 110);
  assert.equal((await getShip(ctx, 'a1'))?.wins, 1);
  assert.equal((await getShip(ctx, 'b2'))?.wins, 0);
  assert.equal((await getShip(ctx, 'b2'))?.played, 1);
});

test('cerrar dos veces no reparte XP dos veces', async () => {
  const ctx = await scenario();
  await finalizeBattle(ctx, DAY);
  const again = await finalizeBattle(ctx, DAY);

  assert.equal(again.outcome, 'A');
  assert.equal((await getShip(ctx, 'a1'))?.xp, 110);
  assert.equal((await getShip(ctx, 'a1'))?.played, 1);
});

test('la racha suma si jugó ayer y se refleja en la XP', async () => {
  const ctx = await scenario();
  await ctx.store.hSet(keys.ship('a2'), { lastDay: '2026-12-01', streak: '3' });
  await finalizeBattle(ctx, DAY);

  const result = await getPlayerResult(ctx, DAY, 'a2');
  assert.equal(result?.streak, 4);
  assert.equal(result?.xp, 10 + 30 + 20 + 15); // racha 4 → +15
  assert.equal((await getShip(ctx, 'a2'))?.lastDay, DAY);
});

test('la racha se reinicia si faltó algún día', async () => {
  const ctx = await scenario();
  await ctx.store.hSet(keys.ship('a2'), { lastDay: '2026-11-28', streak: '9' });
  await finalizeBattle(ctx, DAY);
  assert.equal((await getPlayerResult(ctx, DAY, 'a2'))?.streak, 1);
});

test('subir de nivel se avisa en el resultado', async () => {
  const ctx = await scenario();
  await ctx.store.hSet(keys.ship('a2'), { xp: '95' });
  await finalizeBattle(ctx, DAY);

  const result = await getPlayerResult(ctx, DAY, 'a2');
  assert.equal(result?.totalXp, 155);
  assert.equal(result?.level, 2);
  assert.equal(result?.rank, 'Marinero');
  assert.equal(result?.leveledUp, true);
  assert.equal((await getPlayerResult(ctx, DAY, 'a3'))?.leveledUp, false);
});

test('los supervivientes son del bando ganador con el barco a flote', async () => {
  const ctx = await scenario();
  const summary = await finalizeBattle(ctx, DAY);
  assert.equal(summary.survivors, 3); // a1, a2, a3
});

test('si un bando no tiene jugadores no hay batalla pero sí XP de participación', async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: '' });
  await join(ctx, 'solo', 'A');
  const summary = await finalizeBattle(ctx, DAY);

  assert.equal(summary.outcome, 'none');
  const result = await getPlayerResult(ctx, DAY, 'solo');
  assert.equal(result?.won, false);
  assert.equal(result?.xp, 10 + 30); // participa y sobrevive
});

test('cerrar una batalla inexistente da error', async () => {
  const ctx = makeCtx();
  await assert.rejects(finalizeBattle(ctx, DAY), (error) => {
    assert.ok(error instanceof GameError);
    assert.equal(error.code, 'no_battle');
    return true;
  });
});

test('comentario final con ganador y almirante del día', async () => {
  const ctx = await scenario();
  const summary = await finalizeBattle(ctx, DAY);
  assert.equal(
    finalComment(summary),
    '⚓ Final: 🍍 Team Pineapple 50% vs 🚫 Team No Pineapple 0%. Pineapple wins! Admiral of the day: u/u_a1 (1 sinking).'
  );
});

test('comentario final en empate y sin batalla', async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: '' });
  const battle = (await getBattle(ctx, DAY))!;
  const summary = await buildSummary(ctx, { ...battle, winner: 'draw' });
  assert.match(finalComment(summary), /It's a draw!/);
  const none = await buildSummary(ctx, { ...battle, winner: 'none' });
  assert.match(finalComment(none), /Not enough players/);
  assert.doesNotMatch(finalComment(none), /Admiral/);
});
