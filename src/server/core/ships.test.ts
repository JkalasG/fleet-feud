import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.ts';
import { joinBattle, getPlayer } from './join.ts';
import { getOrCreateShip, updateShip } from './ships.ts';
import { makeCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';
import { DEFAULT_LOOK } from '../../shared/ship.ts';

const DAY = '2026-12-02';
const valid = { name: 'HMS Pickle', look: { ...DEFAULT_LOOK, color: 'red' } };

test('cambia nombre y color del barco', async () => {
  const ctx = makeCtx();
  const ship = await updateShip(ctx, { userId: 'u1', username: 'ana', day: null, update: valid });
  assert.equal(ship.name, 'HMS Pickle');
  assert.equal(ship.look.color, 'red');
  assert.equal((await getOrCreateShip(ctx, 'u1', 'ana')).name, 'HMS Pickle');
});

test('rechaza nombres vacíos, largos y prohibidos', async () => {
  const ctx = makeCtx();
  for (const name of ['', '   ', 'x'.repeat(21), 'Fuck Boat']) {
    await assert.rejects(
      updateShip(ctx, { userId: 'u1', username: 'ana', day: null, update: { ...valid, name } }),
      { code: 'invalid' }
    );
  }
});

test('rechaza piezas que no existen o no están desbloqueadas', async () => {
  const ctx = makeCtx();
  const look = { ...DEFAULT_LOOK, hull: 'galleon' };
  await assert.rejects(
    updateShip(ctx, { userId: 'u1', username: 'ana', day: null, update: { name: 'Ok', look } }),
    { code: 'invalid' }
  );
  await assert.rejects(
    updateShip(ctx, { userId: 'u1', username: 'ana', day: null, update: 'basura' }),
    { code: 'invalid' }
  );
});

test('si ya está en una batalla, el nombre nuevo se ve en ella', async () => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: 't3_x' });
  await joinBattle(ctx, { day: DAY, userId: 'u1', username: 'ana', side: 'A' });
  await updateShip(ctx, { userId: 'u1', username: 'ana', day: DAY, update: valid });
  assert.equal((await getPlayer(ctx, DAY, 'u1'))?.shipName, 'HMS Pickle');
});
