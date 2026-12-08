import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.ts';
import { finalizeBattle } from './close.ts';
import { HOUR_MS } from './context.ts';
import { getPlayer, joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { move } from './move.ts';
import { spy } from './spy.ts';
import { getGameState } from './state.ts';
import { makeCtx, type TestCtx, shoot, sink } from './testing.ts';
import { POLLS } from '../../shared/polls.ts';
import type { Cell } from '../../shared/sea.ts';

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

const stateOf = async (ctx: TestCtx, userId: string | null) =>
  (await getGameState(ctx, { day: DAY, userId }))!;

test('sin batalla no hay estado', async () => {
  const ctx = makeCtx();
  assert.equal(await getGameState(ctx, { day: DAY, userId: 'x' }), null);
});

test('quien aún no se unió ve la encuesta y el reparto de bandos, nada más', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  const state = await stateOf(ctx, 'visitor');
  assert.equal(state.me, null);
  assert.equal(state.enemy, null);
  assert.equal(state.battle.question, 'Pineapple on pizza?');
  assert.equal(state.battle.countA, 1);
  assert.equal(state.battle.endsAt, Date.parse('2026-12-03T00:00:00Z'));
  assert.equal((await stateOf(ctx, null)).me, null);
});

test('un jugador ve su barco y su disponibilidad', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const state = await stateOf(ctx, 'a1');

  assert.equal(state.me?.side, 'A');
  assert.equal(state.me?.alive, true);
  assert.deepEqual(state.me?.cell, await where(ctx, 'a1'));
  assert.equal(state.me?.actionReady, true);
  assert.equal(state.me?.canMove, true);
  assert.equal(state.me?.spottedAt, null);
  // Con los 3 disparos cargados no hay nada que esperar.
  assert.equal(state.me?.shots, 3);
  assert.equal(state.me?.maxShots, 3);
  assert.equal(state.me?.nextActionAt, ctx.now());
  assert.equal(state.me?.hp, 15);
  assert.equal(state.me?.maxHp, 15);
  assert.equal(state.me?.damageDealt, 0);
  assert.equal(state.ship?.name, 'SS u_a1');
});

test('la racha de hoy ya cuenta jugar hoy: empieza en 1 y sigue si ayer también jugó', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  await join(ctx, 'a3', 'A');
  // Primera vez: jugar hoy empieza una racha de 1.
  assert.equal((await stateOf(ctx, 'a1')).ship?.streakToday, 1);
  // Jugó ayer con 3 días seguidos: hoy serían 4.
  await ctx.store.hSet(keys.ship('a2'), { lastDay: '2026-12-01', streak: '3' });
  assert.equal((await stateOf(ctx, 'a2')).ship?.streak, 3);
  assert.equal((await stateOf(ctx, 'a2')).ship?.streakToday, 4);
  // Faltó un día: la racha se rompe y hoy vuelve a 1.
  await ctx.store.hSet(keys.ship('a3'), { lastDay: '2026-11-29', streak: '5' });
  assert.equal((await stateOf(ctx, 'a3')).ship?.streakToday, 1);
});

test('ANTITRAMPAS: el estado no revela barcos enemigos a flote', async () => {
  const ctx = await start();
  for (let n = 0; n < 6; n++) await join(ctx, `a${n}`, 'A');
  for (let n = 0; n < 6; n++) await join(ctx, `b${n}`, 'B');

  // a0 falla un disparo: el resultado es público pero no revela a nadie.
  await shoot(ctx, { day: DAY, userId: 'a0', cell: { x: 0, y: 0 } });
  const json = JSON.stringify(await stateOf(ctx, 'a0'));

  for (let n = 0; n < 6; n++) {
    assert.equal(json.includes(`u_b${n}`), false, `se filtró u_b${n}`);
    assert.equal(json.includes(`SS u_b${n}`), false);
  }
  // Ni siquiera las posiciones de sus propios compañeros.
  for (let n = 1; n < 6; n++) assert.equal(json.includes(`u_a${n}`), false);
});

test('un impacto es público: nombre del barco hundido y de quién disparó', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const target = await where(ctx, 'b1');
  await sink(ctx, { day: DAY, userId: 'a1', cell: target });

  const attacker = await stateOf(ctx, 'a1');
  assert.equal(attacker.enemy?.shots.length, 1);
  assert.equal(attacker.enemy?.shots[0]?.result, 'hit');
  assert.equal(attacker.enemy?.shots[0]?.ship?.username, 'u_b1');
  assert.equal(attacker.enemy?.shots[0]?.by, 'u_a1');

  // La víctima lo ve en su propio mar.
  const victim = await stateOf(ctx, 'b1');
  assert.equal(victim.mine?.shots.length, 1);
  assert.equal(victim.me?.alive, false);
  assert.equal(victim.me?.canMove, false);
});

test('el espía solo ve los barcos que localizó, con la hora', async () => {
  const ctx = await start();
  for (let n = 0; n < 4; n++) await join(ctx, `a${n}`, 'A');
  for (let n = 0; n < 4; n++) await join(ctx, `b${n}`, 'B');
  await sink(ctx, { day: DAY, userId: 'b0', cell: await where(ctx, 'a0') });
  ctx.clock.now += HOUR_MS;
  const seen = await where(ctx, 'b1');
  await spy(ctx, { day: DAY, userId: 'a0', cell: seen });

  const state = await stateOf(ctx, 'a0');
  assert.equal(state.me?.alive, false);
  assert.ok((state.enemy?.spotted.length ?? 0) >= 1);
  const found = state.enemy?.spotted.find((s) => s.ship.username === 'u_b1');
  assert.equal(found?.at, ctx.now());
  assert.deepEqual({ x: found?.x, y: found?.y }, seen);

  // Un compañero de equipo también ve esa información.
  const mate = await stateOf(ctx, 'a1');
  assert.ok(mate.enemy?.spotted.some((s) => s.ship.username === 'u_b1'));

  // Y los barcos del enemigo que no fueron revelados siguen ocultos. b0 queda fuera de la
  // comprobación porque su nombre es público: fue quien hundió a a0.
  const json = JSON.stringify(mate);
  const hidden = ['b1', 'b2', 'b3'].filter(
    (id) => !state.enemy?.spotted.some((s) => s.ship.username === `u_${id}`)
  );
  for (const id of hidden) assert.equal(json.includes(`u_${id}`), false);
});

test('el aviso "te han localizado" lo ve el dueño y desaparece al moverse', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  await join(ctx, 'b1', 'B');
  await sink(ctx, { day: DAY, userId: 'b1', cell: await where(ctx, 'a2') });
  ctx.clock.now += HOUR_MS;
  await spy(ctx, { day: DAY, userId: 'a2', cell: await where(ctx, 'b1') });

  const warned = await stateOf(ctx, 'b1');
  assert.equal(warned.me?.spottedAt, ctx.now());
  // Los demás no ven ese aviso.
  assert.equal((await stateOf(ctx, 'a1')).me?.spottedAt, null);

  // b1 se mueve a una casilla libre (se busca una cualquiera).
  let free: Cell | null = null;
  for (let y = 0; y < 10 && !free; y++) {
    for (let x = 0; x < 10 && !free; x++) {
      if (x === warned.me?.cell.x && y === warned.me?.cell.y) continue;
      free = { x, y };
    }
  }
  await move(ctx, { day: DAY, userId: 'b1', cell: free! });
  const after = await stateOf(ctx, 'b1');
  assert.equal(after.me?.spottedAt, null);
  assert.equal(after.me?.canMove, false);
});

test('al gastar los 3 disparos la acción deja de estar disponible hasta la siguiente carga', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  const cells = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ];
  await shoot(ctx, { day: DAY, userId: 'a1', cell: cells[0]! });
  const one = (await stateOf(ctx, 'a1')).me;
  assert.equal(one?.shots, 2);
  assert.equal(one?.actionReady, true);
  assert.equal(one?.nextActionAt, Date.parse('2026-12-02T10:50:00Z'));

  await shoot(ctx, { day: DAY, userId: 'a1', cell: cells[1]! });
  await shoot(ctx, { day: DAY, userId: 'a1', cell: cells[2]! });
  const none = (await stateOf(ctx, 'a1')).me;
  assert.equal(none?.shots, 0);
  assert.equal(none?.actionReady, false);

  ctx.clock.now += 20 * 60_000;
  const again = (await stateOf(ctx, 'a1')).me;
  assert.equal(again?.shots, 1);
  assert.equal(again?.actionReady, true);
});

test('la vida de los barcos tocados es pública: la ven los dos bandos y los aliados', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  await join(ctx, 'b1', 'B');
  const target = await where(ctx, 'b1');
  await shoot(ctx, { day: DAY, userId: 'a1', cell: target, damage: 5 });
  await shoot(ctx, { day: DAY, userId: 'a1', cell: target, damage: 2 });

  const attacker = await stateOf(ctx, 'a1');
  assert.equal(attacker.enemy?.shots.length, 1);
  assert.equal(attacker.enemy?.shots[0]?.result, 'hit');
  assert.equal(attacker.enemy?.shots[0]?.hp, 8);
  assert.equal(attacker.me?.damageDealt, 7);

  // El dueño ve su propia vida, y su equipo la ve en el aliado.
  const victim = await stateOf(ctx, 'b1');
  assert.equal(victim.me?.hp, 8);
  assert.equal(victim.me?.alive, true);
  assert.equal(victim.mine?.shots[0]?.hp, 8);
  await join(ctx, 'b2', 'B');
  const mate = await stateOf(ctx, 'b2');
  assert.deepEqual(mate.mine?.allies.map((ally) => ally.hp), [8]);
});

test('el bonus de bando pequeño aparece en la vista del jugador', async () => {
  const ctx = await start();
  await join(ctx, 'b1', 'B');
  for (let n = 0; n < 8; n++) await join(ctx, `a${n}`, 'A');
  const small = await stateOf(ctx, 'b1');
  const big = await stateOf(ctx, 'a0');
  assert.equal(small.me?.shotShape, 'diamond13'); // R = 8
  assert.equal(big.me?.shotShape, 'single');
});

test('al cerrar la batalla el jugador ve su tarjeta de resultados', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'b1', 'B');
  assert.equal((await stateOf(ctx, 'a1')).result, null);
  await finalizeBattle(ctx, DAY);

  const state = await stateOf(ctx, 'a1');
  assert.equal(state.battle.status, 'closed');
  assert.equal(state.result?.survived, true);
  assert.equal(state.result?.xp, 40); // participa + sobrevive; empate sin ganador
  assert.equal(state.me?.actionReady, false);
});

test('mi mar muestra a mis aliados pero nunca a los enemigos', async () => {
  const ctx = await start();
  await join(ctx, 'a1', 'A');
  await join(ctx, 'a2', 'A');
  await join(ctx, 'b1', 'B');
  const state = await stateOf(ctx, 'a1');
  const allies = state.mine!.allies;
  assert.equal(allies.length, 1);
  assert.deepEqual({ x: allies[0]!.x, y: allies[0]!.y }, await where(ctx, 'a2'));
  assert.equal(allies[0]!.alive, true);
  const enemy = await where(ctx, 'b1');
  assert.ok(!allies.some((a) => a.x === enemy.x && a.y === enemy.y));
  assert.ok(!JSON.stringify(state).includes('"u_b1"'));
});

test('desde una batalla cerrada se puede saltar al post de la batalla abierta', async () => {
  const ctx = await start();
  assert.equal((await stateOf(ctx, null)).todayPostId, undefined);
  await finalizeBattle(ctx, DAY);
  assert.equal((await stateOf(ctx, null)).todayPostId, undefined);
  await createBattle(ctx, { day: '2026-12-03', poll: POLLS[1]!, postId: 't3_y' });
  assert.equal((await stateOf(ctx, null)).todayPostId, 't3_y');
});
