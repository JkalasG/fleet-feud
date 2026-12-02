import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, getBattle } from './battle.ts';
import { getPlayer, isBanned, joinBattle } from './join.ts';
import { addQuestions, banUser, renameShip, replaceQuestion, unbanUser } from './moderation.ts';
import { extraPolls } from './pollSource.ts';
import { getShip } from './ships.ts';
import { makeCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';

const DAY = '2026-12-02';

const setup = async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: 't3_x' });
  await joinBattle(ctx, { day: DAY, userId: 'u1', username: 'ana', side: 'A' });
  return ctx;
};

test('excluir y readmitir a un usuario', async () => {
  const ctx = await setup();
  await banUser(ctx, { userId: 'u1', username: 'Ana' });
  assert.equal(await isBanned(ctx, 'u1'), true);
  await assert.rejects(joinBattle(ctx, { day: DAY, userId: 'u1', username: 'ana', side: 'A' }), { code: 'banned' });
  await unbanUser(ctx, { userId: 'u1', username: 'Ana' });
  assert.equal(await isBanned(ctx, 'u1'), false);
});

test('renombrar un barco cambia el barco y su nombre en la batalla de hoy', async () => {
  const ctx = await setup();
  await renameShip(ctx, { userId: 'u1', username: 'ana', name: 'HMS Calm', day: DAY });
  assert.equal((await getShip(ctx, 'u1'))?.name, 'HMS Calm');
  assert.equal((await getPlayer(ctx, DAY, 'u1'))?.shipName, 'HMS Calm');
  await assert.rejects(renameShip(ctx, { userId: 'u1', username: 'ana', name: 'Fuck', day: DAY }), { code: 'invalid' });
});

test('reemplazar la pregunta de hoy', async () => {
  const ctx = await setup();
  await replaceQuestion(ctx, { day: DAY, line: 'Best season? | ☀️ Summer | ❄️ Winter' });
  const battle = await getBattle(ctx, DAY);
  assert.equal(battle?.question, 'Best season?');
  assert.equal(battle?.optionB, 'Winter');
  await assert.rejects(replaceQuestion(ctx, { day: DAY, line: 'sin formato' }), { code: 'invalid' });
  await assert.rejects(replaceQuestion(ctx, { day: '2020-01-01', line: 'A? | a | b' }), { code: 'no_battle' });
});

test('añadir preguntas guarda las válidas y devuelve las rechazadas', async () => {
  const ctx = makeCtx();
  const result = await addQuestions(ctx, 'Q1? | 🍎 Apple | 🍌 Banana\nmal\nQ2? | Left | Right');
  assert.equal(result.added, 2);
  assert.deepEqual(result.rejected, ['mal']);
  assert.equal((await extraPolls(ctx)).length, 2);
});
