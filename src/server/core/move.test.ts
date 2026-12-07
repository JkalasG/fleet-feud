import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.ts';
import { DAY_MS, GameError, HOUR_MS } from './context.ts';
import { getPlayer, joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { move } from './move.ts';
import { spy } from './spy.ts';
import { makeCtx, type TestCtx, shoot, sink } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';
import { cellKey, MIN_SEA_SIZE, type Cell } from '../../shared/sea.ts';

const DAY = '2026-12-02';

const start = async (): Promise<TestCtx> => {
  const ctx = makeCtx();
  await createBattle(ctx, { day: DAY, poll: POLLS[0]!, postId: 't3_x' });
  return ctx;
};

const join = (ctx: TestCtx, id: string, side: 'A' | 'B') =>
  joinBattle(ctx, { day: DAY, userId: id, username: `u_${id}`, side });

const where = async (ctx: TestCtx, id: string): Promise<Cell> => {
  const p = await getPlayer(ctx, DAY, id);
  return { x: p!.x, y: p!.y };
};

const code = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GameError) return error.code;
    throw error;
  }
  return 'no_error';
};

/** Una casilla de un mar de 15×15 distinta de la actual y sin nadie. */
const freeCell = async (ctx: TestCtx, sea: 'A' | 'B'): Promise<Cell> => {
  for (let y = 0; y < MIN_SEA_SIZE; y++) {
    for (let x = 0; x < MIN_SEA_SIZE; x++) {
      const taken = await ctx.store.hGet(keys.occupancy(DAY, sea), cellKey({ x, y }));
      if (!taken) return { x, y };
    }
  }
  throw new Error('mar lleno');
};

test('mover cambia la posición y libera la casilla antigua', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  const from = await where(ctx, 'a1');
  const to = await freeCell(ctx, 'A');

  const result = await move(ctx, { day: DAY, userId: 'a1', cell: to });
  assert.deepEqual(result, { from, to });
  assert.deepEqual(await where(ctx, 'a1'), to);
  assert.equal(await ctx.store.hGet(keys.occupancy(DAY, 'A'), cellKey(from)), undefined);
  assert.equal(await ctx.store.hGet(keys.occupancy(DAY, 'A'), cellKey(to)), 'a1');
});

test('solo un movimiento al día', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await move(ctx, { day: DAY, userId: 'a1', cell: await freeCell(ctx, 'A') });

  ctx.clock.now += 2 * HOUR_MS; // aunque pasen horas, sigue siendo el mismo día
  assert.equal(
    await code(move(ctx, { day: DAY, userId: 'a1', cell: await freeCell(ctx, 'A') })),
    'already_moved'
  );
  assert.ok(ctx.now() < Date.parse('2026-12-03T00:00:00Z') + DAY_MS);
});

test('no se puede mover a una casilla ocupada, la propia o fuera del mar', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  const mine = await where(ctx, 'a1');

  assert.equal(
    await code(move(ctx, { day: DAY, userId: 'a1', cell: await where(ctx, 'a2') })),
    'cell_taken'
  );
  assert.equal(
    await code(move(ctx, { day: DAY, userId: 'a1', cell: mine })),
    'cell_taken'
  );
  assert.equal(
    await code(move(ctx, { day: DAY, userId: 'a1', cell: { x: MIN_SEA_SIZE, y: 0 } })),
    'out_of_bounds'
  );
  // Ninguno de los intentos fallidos gastó el movimiento del día.
  const ok = await move(ctx, { day: DAY, userId: 'a1', cell: await freeCell(ctx, 'A') });
  assert.ok(ok.to);
});

test('no se puede mover a una casilla que ya fue disparada', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const water = await freeCell(ctx, 'A');
  await ctx.store.hSet(keys.shots(DAY, 'A'), {
    [cellKey(water)]: '{"r":"w","by":"b1","byName":"u_b1","at":1}',
  });
  assert.equal(
    await code(move(ctx, { day: DAY, userId: 'a1', cell: water })),
    'cell_shot'
  );
});

test('un barco hundido no se puede mover', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  await sink(ctx, { day: DAY, userId: 'b1', cell: await where(ctx, 'a1') });
  assert.equal(
    await code(move(ctx, { day: DAY, userId: 'a1', cell: await freeCell(ctx, 'A') })),
    'ship_sunk'
  );
});

test('dos barcos que intentan la misma casilla: solo uno la consigue', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  const target = await freeCell(ctx, 'A');
  const results = await Promise.allSettled([
    move(ctx, { day: DAY, userId: 'a1', cell: target }),
    move(ctx, { day: DAY, userId: 'a2', cell: target }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const owner = await ctx.store.hGet(keys.occupancy(DAY, 'A'), cellKey(target));
  assert.ok(owner === 'a1' || owner === 'a2');
});

test('moverse a tiempo quita el aviso y la marca vieja del enemigo ya no es cierta', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  await join(ctx, 'b1', 'B');

  // a2 es hundido y espía: localiza a b1.
  await sink(ctx, { day: DAY, userId: 'b1', cell: await where(ctx, 'a2') });
  ctx.clock.now += HOUR_MS;
  const old = await where(ctx, 'b1');
  await spy(ctx, { day: DAY, userId: 'a2', cell: old });
  assert.ok(await ctx.store.hGet(keys.spotted(DAY), 'b1'));

  // b1 entra a tiempo y se mueve.
  const to = await freeCell(ctx, 'B');
  await move(ctx, { day: DAY, userId: 'b1', cell: to });
  assert.equal(await ctx.store.hGet(keys.spotted(DAY), 'b1'), undefined);

  // La marca antigua sigue en el mapa del enemigo...
  assert.ok(await ctx.store.hGet(keys.scans(DAY, 'B'), cellKey(old)));
  // ...pero disparar ahí ya no hunde a b1: el disparo se pierde en el agua.
  await join(ctx, 'a3', 'A');
  const shot = await shoot(ctx, { day: DAY, userId: 'a3', cell: old });
  assert.equal(shot.cells[0]?.result, 'water');
  assert.equal(shot.sunk.length, 0);
});

test('al mover un barco tocado, su casilla vieja pasa a ser agua para el enemigo', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const old = await where(ctx, 'b1');
  await shoot(ctx, { day: DAY, userId: 'a1', cell: old, damage: 4 });
  const before = await ctx.store.hGet(keys.shots(DAY, 'B'), cellKey(old));
  assert.equal(JSON.parse(before!).r, 'h');

  await move(ctx, { day: DAY, userId: 'b1', cell: await freeCell(ctx, 'B') });
  const after = JSON.parse((await ctx.store.hGet(keys.shots(DAY, 'B'), cellKey(old)))!);
  assert.equal(after.r, 'w');
  assert.equal(after.u, undefined);
  // El barco conserva el daño que ya tenía.
  assert.equal(await ctx.store.hGet(keys.damage(DAY), 'b1'), '4');
});

test('un disparo a la casilla antigua tras mover no da crédito al espía', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  await join(ctx, 'b1', 'B');
  await sink(ctx, { day: DAY, userId: 'b1', cell: await where(ctx, 'a2') });
  ctx.clock.now += HOUR_MS;
  const old = await where(ctx, 'b1');
  await spy(ctx, { day: DAY, userId: 'a2', cell: old });
  await move(ctx, { day: DAY, userId: 'b1', cell: await freeCell(ctx, 'B') });
  await join(ctx, 'a3', 'A');
  await shoot(ctx, { day: DAY, userId: 'a3', cell: old });
  assert.equal((await getPlayer(ctx, DAY, 'a2'))?.spySinks, 0);
});
