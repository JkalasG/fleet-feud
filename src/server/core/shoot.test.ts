import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, getBattle } from './battle.ts';
import { shotStock } from './actions.ts';
import { GameError } from './context.ts';
import { getPlayer, joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { parseShot } from './shoot.ts';
import { makeCtx, shoot, sink, weaken, type TestCtx } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';
import { MAX_HP, MAX_SHOTS, SHOT_RECHARGE_MS } from '../../shared/rules.ts';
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

/** Una casilla del mar de 15×15 donde no hay nadie. */
const emptyCell = async (ctx: TestCtx, sea: 'A' | 'B'): Promise<Cell> => {
  for (let y = 0; y < MIN_SEA_SIZE; y++) {
    for (let x = 0; x < MIN_SEA_SIZE; x++) {
      const taken = await ctx.store.hGet(keys.occupancy(DAY, sea), cellKey({ x, y }));
      if (!taken) return { x, y };
    }
  }
  throw new Error('mar lleno');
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

test('disparar al agua queda marcado como fallo y visible', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const cell = await emptyCell(ctx, 'B');

  const result = await shoot(ctx, { day: DAY, userId: 'a1', cell });
  assert.deepEqual(result.cells, [{ cell, result: 'water' }]);
  assert.equal(result.sunk.length, 0);

  const stored = await ctx.store.hGet(keys.shots(DAY, 'B'), cellKey(cell));
  const shot = parseShot(stored!);
  assert.equal(shot?.r, 'w');
  assert.equal(shot?.byName, 'u_a1');
});

test('un impacto resta vida al barco y no lo hunde mientras le quede', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const cell = await where(ctx, 'b1');

  const result = await shoot(ctx, { day: DAY, userId: 'a1', cell, damage: 4 });
  assert.deepEqual(result.cells, [{ cell, result: 'hit', damage: 4, hp: MAX_HP - 4 }]);
  assert.equal(result.sunk.length, 0);
  assert.equal(await ctx.store.hGet(keys.damage(DAY), 'b1'), '4');
  assert.equal(await ctx.store.hGet(keys.sunk(DAY), 'b1'), undefined);
  assert.equal((await getBattle(ctx, DAY))?.sunkB, 0);
  assert.equal((await getPlayer(ctx, DAY, 'a1'))?.damage, 4);
  assert.equal(parseShot((await ctx.store.hGet(keys.shots(DAY, 'B'), cellKey(cell)))!)?.r, 'h');
});

test('la casilla de un barco que sigue a flote se puede volver a disparar hasta hundirlo', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const cell = await where(ctx, 'b1');

  for (const expected of [10, 5]) {
    const result = await shoot(ctx, { day: DAY, userId: 'a1', cell });
    assert.equal(result.cells[0]?.hp, expected);
    assert.equal(result.sunk.length, 0);
  }
  const last = await shoot(ctx, { day: DAY, userId: 'a1', cell });
  assert.equal(last.cells[0]?.hp, 0);
  assert.equal(last.sunk.length, 1);
  assert.equal(last.sunk[0]?.userId, 'b1');

  // Los restos ya no se disparan, y fallar no gasta el disparo.
  const before = (await shotStock(ctx, DAY, (await getPlayer(ctx, DAY, 'a1'))!)).stored;
  ctx.clock.now += SHOT_RECHARGE_MS;
  assert.equal(await code(shoot(ctx, { day: DAY, userId: 'a1', cell })), 'already_shot');
  assert.equal(
    (await shotStock(ctx, DAY, (await getPlayer(ctx, DAY, 'a1'))!)).stored,
    before + 1
  );
});

test('el daño de un disparo tiene que ser un entero de 1 a 5 y no gasta el disparo', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const cell = await where(ctx, 'b1');
  for (const damage of [0, 6, -1, 2.5, Number.NaN]) {
    assert.equal(await code(shoot(ctx, { day: DAY, userId: 'a1', cell, damage })), 'invalid');
  }
  const stock = await shotStock(ctx, DAY, (await getPlayer(ctx, DAY, 'a1'))!);
  assert.equal(stock.stored, MAX_SHOTS);
});

test('el impacto que deja el barco a cero lo hunde y lo anuncia con su nombre y usuario', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const cell = await where(ctx, 'b1');
  await weaken(ctx, DAY, 'b1', 3);

  const result = await shoot(ctx, { day: DAY, userId: 'a1', cell });
  assert.equal(result.cells[0]?.result, 'hit');
  assert.equal(result.cells[0]?.hp, 0);
  assert.equal(result.sunk.length, 1);
  assert.equal(result.sunk[0]?.username, 'u_b1');
  assert.equal(result.sunk[0]?.shipName, 'SS u_b1');

  assert.ok(await ctx.store.hGet(keys.sunk(DAY), 'b1'));
  const battle = await getBattle(ctx, DAY);
  assert.equal(battle?.sunkB, 1);
  assert.equal(battle?.sunkA, 0);
  assert.equal(battle?.lastSinkB, ctx.now());
  assert.equal((await getPlayer(ctx, DAY, 'a1'))?.sinks, 1);
  const board = await ctx.store.zRange(keys.board(DAY, 'gunners'), 0, -1, {
    by: 'rank',
  });
  assert.deepEqual(board, [{ member: 'a1', score: 1 }]);
});

/** Casillas del mar de B sin barcos, para disparar al agua tantas veces como haga falta. */
const waters = async (ctx: TestCtx, count: number): Promise<Cell[]> => {
  const out: Cell[] = [];
  for (let y = 0; y < MIN_SEA_SIZE && out.length < count; y++) {
    for (let x = 0; x < MIN_SEA_SIZE && out.length < count; x++) {
      if (!(await ctx.store.hGet(keys.occupancy(DAY, 'B'), cellKey({ x, y })))) out.push({ x, y });
    }
  }
  return out;
};

test('se empieza con 3 disparos y el cuarto espera a que se cargue uno (cada 20 minutos)', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const player = (await getPlayer(ctx, DAY, 'a1'))!;
  assert.deepEqual(await shotStock(ctx, DAY, player), { stored: MAX_SHOTS, nextAt: null });

  const [first, second, third, fourth] = await waters(ctx, 4);
  for (const cell of [first!, second!, third!]) await shoot(ctx, { day: DAY, userId: 'a1', cell });

  // Se unió a las 10:30, así que sus huecos de 20 min empiezan a las 10:30, 10:50, 11:10…
  const empty = await shotStock(ctx, DAY, player);
  assert.deepEqual(empty, { stored: 0, nextAt: Date.parse('2026-12-02T10:50:00Z') });
  try {
    await shoot(ctx, { day: DAY, userId: 'a1', cell: fourth! });
    assert.fail('debía fallar por falta de disparos');
  } catch (error) {
    assert.ok(error instanceof GameError);
    assert.equal(error.code, 'cooldown');
    assert.equal(error.extra.nextActionAt, Date.parse('2026-12-02T10:50:00Z'));
  }

  ctx.clock.now += SHOT_RECHARGE_MS;
  assert.equal((await shotStock(ctx, DAY, player)).stored, 1);
  assert.ok((await shoot(ctx, { day: DAY, userId: 'a1', cell: fourth! })).cells.length > 0);
  assert.equal(await code(shoot(ctx, { day: DAY, userId: 'a1', cell: first! })), 'cooldown');
});

test('no se guardan más de 3 disparos aunque pase mucho tiempo', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  ctx.clock.now += 5 * SHOT_RECHARGE_MS;
  const cells = await waters(ctx, 4);
  for (const cell of cells.slice(0, 3)) await shoot(ctx, { day: DAY, userId: 'a1', cell });
  assert.equal(
    await code(shoot(ctx, { day: DAY, userId: 'a1', cell: cells[3]! })),
    'cooldown'
  );
});

test('disparos simultáneos del mismo jugador: gastan huecos distintos y no pasan de 3', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const cells = await waters(ctx, 5);
  const outcomes = await Promise.allSettled(
    cells.map((cell) => shoot(ctx, { day: DAY, userId: 'a1', cell }))
  );
  assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, MAX_SHOTS);
});

test('disparar a una casilla ya disparada falla y no gasta el turno', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  await join(ctx, 'b1', 'B');
  const cell = await emptyCell(ctx, 'B');
  await shoot(ctx, { day: DAY, userId: 'a1', cell });

  assert.equal(
    await code(shoot(ctx, { day: DAY, userId: 'a2', cell })),
    'already_shot'
  );
  // a2 conserva todos sus disparos.
  assert.equal(
    (await shotStock(ctx, DAY, (await getPlayer(ctx, DAY, 'a2'))!)).stored,
    MAX_SHOTS
  );
  const other = { x: (cell.x + 3) % MIN_SEA_SIZE, y: (cell.y + 3) % MIN_SEA_SIZE };
  assert.ok((await shoot(ctx, { day: DAY, userId: 'a2', cell: other })).cells.length > 0);
});

test('no se puede disparar fuera del mar, sin unirse o con el barco hundido', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');

  assert.equal(
    await code(shoot(ctx, { day: DAY, userId: 'a1', cell: { x: MIN_SEA_SIZE, y: 0 } })),
    'out_of_bounds'
  );
  assert.equal(
    await code(shoot(ctx, { day: DAY, userId: 'ghost', cell: { x: 0, y: 0 } })),
    'not_joined'
  );

  await ctx.store.hSet(keys.sunk(DAY), { a1: '1' });
  assert.equal(
    await code(shoot(ctx, { day: DAY, userId: 'a1', cell: { x: 0, y: 0 } })),
    'ship_sunk'
  );
});

test('no se puede disparar con la batalla cerrada o sin batalla', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await ctx.store.hSet(keys.battle(DAY), { status: 'closed' });
  assert.equal(
    await code(shoot(ctx, { day: DAY, userId: 'a1', cell: { x: 0, y: 0 } })),
    'battle_closed'
  );
  assert.equal(
    await code(shoot(ctx, { day: '2020-01-01', userId: 'a1', cell: { x: 0, y: 0 } })),
    'no_battle'
  );
});

test('el bando pequeño dispara en área y puede hundir varios barcos', async () => {
  const ctx = await start();
  // B es el bando pequeño (2) frente a A (30): R = 15, máximo → rombo de 13 casillas.
  await join(ctx, 'b1', 'B');
  await join(ctx, 'b2', 'B');
  for (let n = 0; n < 30; n++) await join(ctx, `a${n}`, 'A');

  // Se colocan a mano dos barcos de A pegados para asegurar el doble impacto.
  const move = async (id: string, cell: Cell) => {
    const old = await where(ctx, id);
    await ctx.store.hDel(keys.occupancy(DAY, 'A'), [cellKey(old)]);
    await ctx.store.hSet(keys.occupancy(DAY, 'A'), { [cellKey(cell)]: id });
    await ctx.store.hSet(keys.player(DAY, id), { x: String(cell.x), y: String(cell.y) });
  };
  await ctx.store.hDel(keys.occupancy(DAY, 'A'), [cellKey({ x: 6, y: 6 }), cellKey({ x: 7, y: 6 })]);
  await move('a0', { x: 6, y: 6 });
  await move('a1', { x: 7, y: 6 });
  await weaken(ctx, DAY, 'a0');
  await weaken(ctx, DAY, 'a1');

  const result = await shoot(ctx, { day: DAY, userId: 'b1', cell: { x: 6, y: 6 } });
  assert.equal(result.cells.length, 13);
  assert.ok(result.sunk.map((s) => s.userId).includes('a0'));
  assert.ok(result.sunk.map((s) => s.userId).includes('a1'));
  assert.equal((await getPlayer(ctx, DAY, 'b1'))?.sinks, result.sunk.length);
});

test('en un disparo de área cada barco tocado recibe el daño completo', async () => {
  const ctx = await start();
  await join(ctx, 'b1', 'B');
  await join(ctx, 'b2', 'B');
  for (let n = 0; n < 30; n++) await join(ctx, `a${n}`, 'A');
  const place = async (id: string, cell: Cell) => {
    const old = await where(ctx, id);
    await ctx.store.hDel(keys.occupancy(DAY, 'A'), [cellKey(old)]);
    await ctx.store.hSet(keys.occupancy(DAY, 'A'), { [cellKey(cell)]: id });
    await ctx.store.hSet(keys.player(DAY, id), { x: String(cell.x), y: String(cell.y) });
  };
  await ctx.store.hDel(keys.occupancy(DAY, 'A'), [cellKey({ x: 6, y: 6 }), cellKey({ x: 7, y: 6 })]);
  await place('a0', { x: 6, y: 6 });
  await place('a1', { x: 7, y: 6 });

  const result = await shoot(ctx, { day: DAY, userId: 'b1', cell: { x: 6, y: 6 }, damage: 3 });
  // Puede haber otros barcos en el rombo; los dos puestos a mano reciben el daño completo.
  const hits = result.cells.filter((c) => c.result === 'hit');
  const pair = hits.filter((c) => (c.cell.x === 6 || c.cell.x === 7) && c.cell.y === 6);
  assert.deepEqual(pair.map((c) => c.hp), [MAX_HP - 3, MAX_HP - 3]);
  assert.equal(result.sunk.length, 0);
  assert.equal((await getPlayer(ctx, DAY, 'b1'))?.damage, 3 * hits.length);
});

test('el bando grande siempre dispara a una sola casilla', async () => {
  const ctx = await start();
  await join(ctx, 'b1', 'B');
  for (let n = 0; n < 30; n++) await join(ctx, `a${n}`, 'A');
  const cell = await emptyCell(ctx, 'B');
  const result = await shoot(ctx, { day: DAY, userId: 'a0', cell });
  assert.equal(result.cells.length, 1);
});

test('un área que se solapa con casillas ya disparadas las ignora', async () => {
  const ctx = await start();
  await join(ctx, 'b1', 'B');
  await join(ctx, 'b2', 'B');
  for (let n = 0; n < 30; n++) await join(ctx, `a${n}`, 'A');

  await ctx.store.hSet(keys.shots(DAY, 'A'), {
    [cellKey({ x: 5, y: 5 })]: JSON.stringify({ r: 'w', by: 'x', byName: 'x', at: 1 }),
  });
  const result = await shoot(ctx, { day: DAY, userId: 'b1', cell: { x: 5, y: 5 } });
  assert.equal(result.skipped, 1);
  assert.equal(result.cells.length, 12);
});

test('hundir el 100 % de una flota suficiente gana la batalla al instante', async () => {
  const ctx = await start();
  for (let n = 0; n < 10; n++) await join(ctx, `a${n}`, 'A');
  for (let n = 0; n < 10; n++) await join(ctx, `b${n}`, 'B');

  let last = null;
  for (let n = 0; n < 10; n++) {
    last = await sink(ctx, {
      day: DAY,
      userId: `a${n}`,
      cell: await where(ctx, `b${n}`),
    });
    if (n < 9) assert.equal(last.totalVictory, null);
  }
  assert.equal(last?.totalVictory?.outcome, 'A');
  const battle = await getBattle(ctx, DAY);
  assert.equal(battle?.status, 'closed');
  assert.equal(battle?.winner, 'A');
  assert.equal(
    await code(shoot(ctx, { day: DAY, userId: 'a0', cell: { x: 0, y: 0 } })),
    'battle_closed'
  );
});

test('con flotas pequeñas hundirlo todo no termina la batalla', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const result = await sink(ctx, {
    day: DAY,
    userId: 'a1',
    cell: await where(ctx, 'b1'),
  });
  assert.equal(result.sunk.length, 1);
  assert.equal(result.totalVictory, null);
  assert.equal((await getBattle(ctx, DAY))?.status, 'open');
});
