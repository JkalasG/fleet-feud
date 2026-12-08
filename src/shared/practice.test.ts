import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AIMED_DAMAGE,
  createPractice,
  ghostTurn,
  layoutSignature,
  newLayout,
  outcomeOf,
  playerMove,
  playerScan,
  playerShoot,
  PracticeRuleError,
  SHOOTERS_PER_TURN,
  TEAM_SIZE,
} from './practice.ts';

const lcg = (seed: number) => {
  let s = seed >>> 0;
  return (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

test('cada equipo tiene 30 casillas distintas', () => {
  const layout = newLayout(lcg(1), null);
  assert.equal(new Set(layout.mine.map((c) => `${c.x},${c.y}`)).size, TEAM_SIZE);
  assert.equal(new Set(layout.enemy.map((c) => `${c.x},${c.y}`)).size, TEAM_SIZE);
});

test('ninguna colocación se repite dos veces seguidas, ni la tuya ni la enemiga', () => {
  const random = lcg(42);
  let memory: { mine: string; enemy: string } | null = null;
  for (let game = 0; game < 300; game += 1) {
    const layout = newLayout(random, memory);
    const next = { mine: layoutSignature(layout.mine), enemy: layoutSignature(layout.enemy) };
    if (memory) {
      assert.notEqual(next.mine, memory.mine);
      assert.notEqual(next.enemy, memory.enemy);
    }
    memory = next;
  }
});

const LAYOUT = {
  mine: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }],
  enemy: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }, { x: 9, y: 5 }],
};

test('los barcos tienen 15 de vida; un impacto resta el daño y el agua solo se dispara una vez', () => {
  const p = createPractice(LAYOUT, 'Me');
  assert.ok(p.enemies.every((ship) => ship.hp === 15));
  const hit = playerShoot(p, { x: 5, y: 5 }, 4);
  assert.equal(hit.result, 'hit');
  assert.equal(hit.damage, 4);
  assert.equal(hit.hp, 11);
  assert.equal(p.enemies[0]?.hp, 11);
  assert.equal(p.enemies[0]?.alive, true);
  assert.equal(p.damageDealt, 4);
  assert.equal(playerShoot(p, { x: 0, y: 9 }, 5).result, 'water');
  assert.throws(() => playerShoot(p, { x: 0, y: 9 }, 5), PracticeRuleError);
});

test('la casilla de un barco a flote se vuelve a disparar hasta hundirlo y los restos no', () => {
  const p = createPractice(LAYOUT, 'Me');
  const cell = { x: 5, y: 5 };
  assert.deepEqual([5, 5, 5].map((damage) => playerShoot(p, cell, damage).hp), [10, 5, 0]);
  assert.equal(p.enemies[0]?.alive, false);
  assert.equal(p.damageDealt, 15);
  // Un solo registro por casilla, aunque se haya disparado tres veces.
  assert.equal(p.shotsAtEnemy.filter((shot) => shot.x === 5 && shot.y === 5).length, 1);
  assert.throws(() => playerShoot(p, cell, 5), { code: 'already_shot' });
});

test('el daño de matar no cuenta de más y tiene que ser un entero de 1 a 5', () => {
  const p = createPractice(LAYOUT, 'Me');
  const ship = p.enemies[0];
  assert.ok(ship);
  ship.hp = 2;
  playerShoot(p, { x: 5, y: 5 }, 5);
  assert.equal(p.damageDealt, 2);
  for (const bad of [0, 6, -1, 2.5, Number.NaN]) {
    assert.throws(() => playerShoot(p, { x: 6, y: 5 }, bad), { code: 'invalid' });
  }
});

test('hundir toda la flota enemiga es victoria y hundir la tuya, derrota', () => {
  const layout = LAYOUT;
  const win = createPractice(layout, 'Me');
  for (const ship of layout.enemy) for (let n = 0; n < 3; n += 1) playerShoot(win, ship, 5);
  assert.equal(outcomeOf(win), 'A');
  // Mis barcos en la primera columna y con 1 de vida: con `random() = 0` cada enemigo dispara a la primera
  // casilla sin disparar (columna a columna, de arriba abajo) con daño 1, así que los tres caen en un turno.
  const lose = createPractice({ ...layout, mine: [0, 1, 2].map((y) => ({ x: 0, y })) }, 'Me');
  for (const ship of lose.mine) ship.hp = 1;
  ghostTurn(lose, () => 0);
  assert.equal(outcomeOf(lose), 'B');
});

test('en un turno solo contestan unos pocos fantasmas por bando, y cada barco tiene su nombre', () => {
  const p = createPractice(newLayout(lcg(7), null), 'Me');
  assert.equal(new Set(p.mine.map((ship) => ship.name)).size, TEAM_SIZE);
  assert.equal(new Set(p.enemies.map((ship) => ship.name)).size, TEAM_SIZE);
  const made = ghostTurn(p, lcg(3));
  assert.equal(made.filter((shot) => shot.by === 'ally').length, SHOOTERS_PER_TURN);
  assert.equal(made.filter((shot) => shot.by === 'enemy').length, SHOOTERS_PER_TURN);
});

/** Turnos (de los 18 primeros) en los que alcanzan tu barco; `move` decide si te apartas tras cada impacto. */
const hitTurns = (move: boolean): number[] => {
  const random = lcg(11);
  const p = createPractice(newLayout(random, null), 'Me');
  const me = p.mine[0];
  assert.ok(me);
  const turns: number[] = [];
  for (let turn = 1; turn <= 18; turn += 1) {
    const before = me.hp;
    ghostTurn(p, random);
    if (me.hp === before) continue;
    assert.equal(before - me.hp, AIMED_DAMAGE);
    turns.push(turn);
    if (!move) continue;
    for (let x = 0; x < p.size && p.underFire; x += 1) {
      for (let y = 0; y < p.size && p.underFire; y += 1) {
        try {
          playerMove(p, { x, y });
        } catch {
          // Casilla ocupada o ya disparada: se prueba la siguiente.
        }
      }
    }
  }
  return turns;
};

test('sin moverte te alcanzan tras tus jugadas 1 y 3, y después desde la 10', () => {
  assert.deepEqual(hitTurns(false), [1, 3, 10, 14, 18]);
});

test('si te mueves tras el primer impacto no te vuelven a dar hasta la jugada 10', () => {
  assert.deepEqual(hitTurns(true), [1, 10, 14, 18]);
});

test('el escaneo solo funciona hundido y revela fantasmas vivos de la zona', () => {
  const p = createPractice({ mine: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }], enemy: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }, { x: 9, y: 5 }] }, 'Me');
  assert.throws(() => playerScan(p, { x: 5, y: 5 }), PracticeRuleError);
  const me = p.mine[0];
  assert.ok(me);
  me.alive = false;
  const result = playerScan(p, { x: 5, y: 5 });
  assert.equal(result.found.length, 2);
});

test('los fantasmas enemigos rematan primero a tus barcos tocados', () => {
  const p = createPractice(LAYOUT, 'Me');
  const ally = p.mine[1];
  assert.ok(ally);
  ally.hp = 8;
  p.shotsAtMine.push({ x: 1, y: 0, result: 'hit', by: 'enemy', shipName: ally.name, damage: 7, hp: 8 });
  // random() = 0.5 → daño 5: el primer disparo lo deja en 3 y el segundo lo hunde. El primer turno además apunta
  // a tu barco, así que ese disparo se aparta.
  const made = ghostTurn(p, () => 0.5).filter((shot) => shot.by === 'enemy' && !(shot.x === 0 && shot.y === 0));
  assert.deepEqual(made.slice(0, 2).map((shot) => [shot.x, shot.y]), [[1, 0], [1, 0]]);
  assert.deepEqual(made.slice(0, 2).map((shot) => shot.hp), [3, 0]);
  assert.equal(ally.alive, false);
  assert.equal(p.shotsAtMine.filter((shot) => shot.x === 1 && shot.y === 0).length, 1);
});

test('mover un barco tocado deja agua en su casilla vieja, pero conserva su vida', () => {
  const p = createPractice(LAYOUT, 'Me');
  const me = p.mine[0];
  assert.ok(me);
  me.hp = 9;
  p.shotsAtMine.push({ x: 0, y: 0, result: 'hit', by: 'enemy', shipName: me.name, damage: 6, hp: 9 });
  playerMove(p, { x: 9, y: 9 });
  const old = p.shotsAtMine.find((shot) => shot.x === 0 && shot.y === 0);
  assert.equal(old?.result, 'water');
  assert.equal(old?.hp, undefined);
  assert.equal(me.hp, 9);
});

test('mover: casilla propia ocupada o disparada se rechaza', () => {
  const p = createPractice({ mine: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }], enemy: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }, { x: 9, y: 5 }] }, 'Me');
  assert.throws(() => playerMove(p, { x: 1, y: 0 }), PracticeRuleError);
  p.shotsAtMine.push({ x: 7, y: 7, result: 'water', by: 'enemy' });
  assert.throws(() => playerMove(p, { x: 7, y: 7 }), PracticeRuleError);
  assert.deepEqual(playerMove(p, { x: 9, y: 9 }), { from: { x: 0, y: 0 }, to: { x: 9, y: 9 } });
});
