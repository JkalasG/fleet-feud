import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, getBattle } from './battle.ts';
import { DAY_MS, GameError, endOfDay } from './context.ts';
import { getPlayer, joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { makeCtx, type TestCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';
import { cellKey, inBounds, MIN_SEA_SIZE, seaSizeFor } from '../../shared/sea.ts';

const DAY = '2026-12-02';

const setup = async (): Promise<TestCtx> => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: 't3_x' });
  return ctx;
};

const join = (ctx: TestCtx, n: number, side: 'A' | 'B' = 'A') =>
  joinBattle(ctx, {
    day: DAY,
    userId: `t2_${n}`,
    username: `user${n}`,
    side,
  });

const errorCode = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GameError) return error.code;
    throw error;
  }
  return 'no_error';
};

test('unirse crea jugador, barco por defecto y casilla ocupada', async () => {
  const ctx = await setup();
  const result = await join(ctx, 1);

  assert.equal(result.alreadyJoined, false);
  assert.equal(result.side, 'A');
  assert.equal(result.ship.name, 'SS user1');
  assert.equal(result.ship.xp, 0);
  assert.ok(inBounds(result.cell, 10));

  const player = await getPlayer(ctx, DAY, 't2_1');
  assert.equal(player?.side, 'A');
  assert.equal(player?.username, 'user1');
  assert.deepEqual({ x: player?.x, y: player?.y }, result.cell);
  assert.equal(
    await ctx.store.hGet(keys.occupancy(DAY, 'A'), cellKey(result.cell)),
    't2_1'
  );
  assert.equal((await getBattle(ctx, DAY))?.countA, 1);
});

test('unirse dos veces no cambia nada ni de bando', async () => {
  const ctx = await setup();
  const first = await join(ctx, 1, 'A');
  const second = await join(ctx, 1, 'B');

  assert.equal(second.alreadyJoined, true);
  assert.equal(second.side, 'A');
  assert.deepEqual(second.cell, first.cell);
  const battle = await getBattle(ctx, DAY);
  assert.equal(battle?.countA, 1);
  assert.equal(battle?.countB, 0);
});

test('dos peticiones simultáneas del mismo jugador cuentan una sola vez', async () => {
  const ctx = await setup();
  await Promise.all([join(ctx, 1, 'A'), join(ctx, 1, 'A')]);
  assert.equal((await getBattle(ctx, DAY))?.countA, 1);
});

test('cada barco ocupa una casilla distinta y el mar crece sin moverlos', async () => {
  const ctx = await setup();
  const cells = new Set<string>();
  const first = await join(ctx, 0);
  cells.add(cellKey(first.cell));

  for (let n = 1; n < 40; n++) {
    const r = await join(ctx, n);
    const key = cellKey(r.cell);
    assert.equal(cells.has(key), false, `casilla repetida ${key}`);
    cells.add(key);
    assert.ok(inBounds(r.cell, seaSizeFor(n + 1)));
    // 15×15 hasta 15 barcos y, desde ahí, una casilla de lado más por barco.
    assert.equal((await getBattle(ctx, DAY))?.sizeA, Math.max(MIN_SEA_SIZE, n + 1));
  }

  const battle = await getBattle(ctx, DAY);
  assert.equal(battle?.countA, 40);
  assert.equal(battle?.sizeA, 40);
  assert.equal(battle?.sizeB, MIN_SEA_SIZE); // el otro mar no cambia
  // El primer barco sigue donde estaba.
  const firstNow = await getPlayer(ctx, DAY, 't2_0');
  assert.deepEqual({ x: firstNow?.x, y: firstNow?.y }, first.cell);
});

test('cada bando tiene su propio mar y su contador', async () => {
  const ctx = await setup();
  await join(ctx, 1, 'A');
  await join(ctx, 2, 'B');
  await join(ctx, 3, 'B');
  const battle = await getBattle(ctx, DAY);
  assert.equal(battle?.countA, 1);
  assert.equal(battle?.countB, 2);
});

test('la colocación evita casillas ya disparadas o reveladas', async () => {
  const ctx = await setup();
  // Mar de 15×15 con todo disparado salvo (7,3) y revelado salvo (7,3).
  for (let y = 0; y < MIN_SEA_SIZE; y++) {
    for (let x = 0; x < MIN_SEA_SIZE; x++) {
      if (x === 7 && y === 3) continue;
      const field = y % 2 === 0 ? keys.shots(DAY, 'A') : keys.scans(DAY, 'A');
      await ctx.store.hSet(field, { [cellKey({ x, y })]: '{}' });
    }
  }
  const result = await join(ctx, 1);
  assert.deepEqual(result.cell, { x: 7, y: 3 });
});

test('el barco persistente se conserva de un día a otro', async () => {
  const ctx = await setup();
  const day1 = await join(ctx, 1);
  await ctx.store.hSet(keys.ship('t2_1'), { name: 'HMS Pickle', xp: '120' });

  const next = '2026-12-03';
  await createBattle(ctx, { day: next, poll: POLLS[1]!, postId: 't3_y' });
  ctx.clock.now += DAY_MS;
  const day2 = await joinBattle(ctx, {
    day: next,
    userId: 't2_1',
    username: 'user1',
    side: 'B',
  });

  assert.equal(day1.ship.name, 'SS user1');
  assert.equal(day2.ship.name, 'HMS Pickle');
  assert.equal(day2.ship.xp, 120);
  assert.equal(day2.side, 'B'); // el bando se elige de nuevo cada día
});

test('no se puede unir sin batalla, con batalla cerrada, pasado el día o excluido', async () => {
  const ctx = makeCtx();
  assert.equal(await errorCode(join(ctx, 1)), 'no_battle');

  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: '' });

  await ctx.store.hSet(keys.banned, { t2_9: '1' });
  assert.equal(await errorCode(join(ctx, 9)), 'banned');

  ctx.clock.now = endOfDay(DAY);
  assert.equal(await errorCode(join(ctx, 2)), 'battle_closed');

  ctx.clock.now = endOfDay(DAY) - 1000;
  await join(ctx, 3); // todavía dentro del día
  await ctx.store.hSet(keys.battle(DAY), { status: 'closed' });
  assert.equal(await errorCode(join(ctx, 4)), 'battle_closed');
});
