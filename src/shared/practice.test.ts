import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createPractice,
  ghostTurn,
  layoutSignature,
  newLayout,
  outcomeOf,
  playerMove,
  playerScan,
  playerShoot,
  PracticeRuleError,
  TEAM_SIZE,
} from './practice.ts';

const lcg = (seed: number) => {
  let s = seed >>> 0;
  return (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

test('cada equipo tiene 5 casillas distintas', () => {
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

test('disparar repetido a la misma casilla falla y un impacto hunde el barco', () => {
  const p = createPractice({ mine: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }], enemy: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }, { x: 9, y: 5 }] }, 'Me');
  assert.equal(playerShoot(p, { x: 5, y: 5 }).result, 'hit');
  assert.equal(p.enemies[0]?.alive, false);
  assert.equal(playerShoot(p, { x: 0, y: 9 }).result, 'water');
  assert.throws(() => playerShoot(p, { x: 0, y: 9 }), PracticeRuleError);
});

test('hundir toda la flota enemiga es victoria y hundir la tuya, derrota', () => {
  const layout = { mine: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }], enemy: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }, { x: 9, y: 5 }] };
  const win = createPractice(layout, 'Me');
  for (const ship of layout.enemy) playerShoot(win, ship);
  assert.equal(outcomeOf(win), 'A');
  // Mis barcos en la primera columna: con `random() = 0` cada enemigo dispara a la primera casilla
  // sin disparar (columna a columna, de arriba abajo), así que los cinco caen en un solo turno.
  const lose = createPractice({ ...layout, mine: [0, 1, 2, 3, 4].map((y) => ({ x: 0, y })) }, 'Me');
  ghostTurn(lose, () => 0);
  assert.equal(outcomeOf(lose), 'B');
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

test('mover: casilla propia ocupada o disparada se rechaza', () => {
  const p = createPractice({ mine: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }], enemy: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }, { x: 9, y: 5 }] }, 'Me');
  assert.throws(() => playerMove(p, { x: 1, y: 0 }), PracticeRuleError);
  p.shotsAtMine.push({ x: 7, y: 7, result: 'water', by: 'enemy' });
  assert.throws(() => playerMove(p, { x: 7, y: 7 }), PracticeRuleError);
  assert.deepEqual(playerMove(p, { x: 9, y: 9 }), { from: { x: 0, y: 0 }, to: { x: 9, y: 9 } });
});
