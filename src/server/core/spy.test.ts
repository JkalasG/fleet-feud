import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.ts';
import { GameError, HOUR_MS } from './context.ts';
import { getPlayer, joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { shoot } from './shoot.ts';
import { parseScan, spy } from './spy.ts';
import { makeCtx, type TestCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';
import { areaCells, cellKey, MIN_SEA_SIZE, type Cell } from '../../shared/sea.ts';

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

/** a1 (A) hundido por b1 (B); queda a1 como espía de A. */
const sunkSpy = async (ctx: TestCtx): Promise<void> => {
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  await shoot(ctx, { day: DAY, userId: 'b1', cell: await where(ctx, 'a1') });
  ctx.clock.now += HOUR_MS; // el espía estrena su primera revelación
};

test('un barco a flote no puede espiar', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  assert.equal(
    await code(spy(ctx, { day: DAY, userId: 'a1', cell: { x: 0, y: 0 } })),
    'not_sunk'
  );
});

test('el espía revela los barcos de la zona y los marca como avistados', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  const target = await where(ctx, 'b1');

  const result = await spy(ctx, { day: DAY, userId: 'a1', cell: target });
  // Sin bonus: 3×3 centrado en la casilla, recortado si cae en el borde del mar.
  assert.equal(result.scanned.length, areaCells(target, 'square3', MIN_SEA_SIZE).length);
  assert.equal(result.spotted.length, 1);
  assert.equal(result.spotted[0]?.username, 'u_b1');
  assert.equal(result.spotted[0]?.shipName, 'SS u_b1');
  assert.deepEqual(result.spotted[0]?.cell, target);

  const stored = await ctx.store.hGet(keys.scans(DAY, 'B'), cellKey(target));
  assert.equal(parseScan(stored!)?.u, 'b1');
  assert.equal(parseScan(stored!)?.at, ctx.now());
});

test('las casillas vacías también quedan registradas como reveladas', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  const result = await spy(ctx, { day: DAY, userId: 'a1', cell: { x: 5, y: 5 } });
  const known = await ctx.store.hGet(keys.scans(DAY, 'B'), cellKey({ x: 5, y: 5 }));
  assert.equal(parseScan(known!)?.u, '');
  assert.ok(result.scanned.length > 0);
});

test('el barco localizado recibe el aviso "te han localizado"', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  await spy(ctx, { day: DAY, userId: 'a1', cell: await where(ctx, 'b1') });

  const flag = await ctx.store.hGet(keys.spotted(DAY), 'b1');
  assert.ok(flag);
  assert.equal(JSON.parse(flag).at, ctx.now());
});

test('una revelación por hora', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  await spy(ctx, { day: DAY, userId: 'a1', cell: { x: 1, y: 1 } });
  assert.equal(
    await code(spy(ctx, { day: DAY, userId: 'a1', cell: { x: 2, y: 2 } })),
    'cooldown'
  );
  ctx.clock.now += HOUR_MS;
  const again = await spy(ctx, { day: DAY, userId: 'a1', cell: { x: 2, y: 2 } });
  assert.ok(again.scanned.length > 0);
});

test('revelar fuera del mar falla sin gastar la hora', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  assert.equal(
    await code(spy(ctx, { day: DAY, userId: 'a1', cell: { x: 99, y: 0 } })),
    'out_of_bounds'
  );
  const ok = await spy(ctx, { day: DAY, userId: 'a1', cell: { x: 1, y: 1 } });
  assert.ok(ok.scanned.length > 0);
});

test('en una esquina la zona se recorta a lo que cae dentro del mar', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  const result = await spy(ctx, { day: DAY, userId: 'a1', cell: { x: 0, y: 0 } });
  assert.equal(result.scanned.length, 4);
});

test('el espía del bando pequeño revela una zona mayor', async () => {
  const ctx = await start();
  // B pequeño (2) contra A (30): R = 15 → 5×5 + puntas = 29 casillas.
  await join(ctx, 'b1', 'B');
  await join(ctx, 'b2', 'B');
  for (let n = 0; n < 30; n++) await join(ctx, `a${n}`, 'A');
  await shoot(ctx, { day: DAY, userId: 'a0', cell: await where(ctx, 'b1') });
  ctx.clock.now += HOUR_MS;

  const result = await spy(ctx, { day: DAY, userId: 'b1', cell: { x: 7, y: 7 } });
  assert.equal(result.scanned.length, 29);
});

test('las casillas ya disparadas no se pisan al espiar', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  const hit = await where(ctx, 'a1'); // casilla de a1 en el mar de A
  // El espía de A mira el mar de B; marcamos un disparo previo ahí.
  await ctx.store.hSet(keys.shots(DAY, 'B'), {
    [cellKey({ x: 5, y: 5 })]: '{"r":"w","by":"x","byName":"x","at":1}',
  });
  const result = await spy(ctx, { day: DAY, userId: 'a1', cell: { x: 5, y: 5 } });
  assert.equal(result.scanned.length, 8);
  assert.equal(
    await ctx.store.hGet(keys.scans(DAY, 'B'), cellKey({ x: 5, y: 5 })),
    undefined
  );
  assert.ok(hit);
});

test('si el barco localizado se hunde después, el espía recibe el crédito', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  const target = await where(ctx, 'b1');
  await spy(ctx, { day: DAY, userId: 'a1', cell: target });

  // Otro compañero de A dispara a la posición revelada.
  await join(ctx, 'a2', 'A');
  const shot = await shoot(ctx, { day: DAY, userId: 'a2', cell: target });
  assert.equal(shot.sunk.length, 1);

  assert.equal((await getPlayer(ctx, DAY, 'a1'))?.spySinks, 1);
  const spies = await ctx.store.zRange(keys.board(DAY, 'spies'), 0, -1, { by: 'rank' });
  assert.deepEqual(spies, [{ member: 'a1', score: 1 }]);
});

test('el crédito del espía no se da dos veces por la misma revelación', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  const target = await where(ctx, 'b1');
  await spy(ctx, { day: DAY, userId: 'a1', cell: target });
  await join(ctx, 'a2', 'A');
  await shoot(ctx, { day: DAY, userId: 'a2', cell: target });
  await assert.rejects(shoot(ctx, { day: DAY, userId: 'a2', cell: target }));
  assert.equal((await getPlayer(ctx, DAY, 'a1'))?.spySinks, 1);
});

test('sin revelación previa, el hundimiento no da crédito de espía', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  await join(ctx, 'a2', 'A');
  await shoot(ctx, { day: DAY, userId: 'a2', cell: await where(ctx, 'b1') });
  assert.equal((await getPlayer(ctx, DAY, 'a1'))?.spySinks, 0);
});

test('los barcos ya hundidos no se vuelven a localizar', async () => {
  const ctx = await start();
  await sunkSpy(ctx);
  await join(ctx, 'a2', 'A');
  const target = await where(ctx, 'b1');
  await shoot(ctx, { day: DAY, userId: 'a2', cell: target });
  const result = await spy(ctx, { day: DAY, userId: 'a1', cell: target });
  assert.equal(result.spotted.length, 0);
});
