import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decideOutcome,
  isTotalVictory,
  otherSide,
  sunkFraction,
  type SideScore,
} from './victory.ts';

const score = (
  enemyTotal: number,
  sunkEnemy: number,
  reachedAt: number | null = null
): SideScore => ({ enemyTotal, sunkEnemy, reachedAt });

test('el bando pequeño gana con mayor porcentaje aunque hunda menos barcos', () => {
  // A es el bando grande (100 barcos) y hunde 10 de los 20 de B = 50 %.
  // B es el bando pequeño (20 barcos) y hunde 75 de los 100 de A = 75 %.
  const a = score(20, 10);
  const b = score(100, 75);
  assert.equal(decideOutcome(a, b), 'B');
});

test('gana quien hunde mayor porcentaje, no mayor número', () => {
  const big = score(20, 10); // 50 %
  const small = score(100, 60); // 60 %
  assert.equal(decideOutcome(big, small), 'B');
  assert.equal(decideOutcome(small, big), 'A');
});

test('fracción hundida', () => {
  assert.equal(sunkFraction(score(20, 5)), 0.25);
  assert.equal(sunkFraction(score(0, 0)), 0);
  assert.equal(sunkFraction(score(10, 12)), 1);
});

test('victoria inmediata al 100 %', () => {
  assert.equal(isTotalVictory(score(10, 10)), true);
  assert.equal(isTotalVictory(score(10, 9)), false);
  assert.equal(isTotalVictory(score(0, 0)), false);
});

test('la victoria inmediata exige una flota rival mínima', () => {
  assert.equal(isTotalVictory(score(3, 3)), false);
  assert.equal(isTotalVictory(score(3, 3), 1), true);
  assert.equal(isTotalVictory(score(9, 9)), false);
  assert.equal(isTotalVictory(score(10, 10)), true);
});

test('empate de porcentaje: gana quien llegó antes', () => {
  const a = score(10, 5, 2000);
  const b = score(20, 10, 1000);
  assert.equal(decideOutcome(a, b), 'B');
  assert.equal(decideOutcome(b, a), 'A');
});

test('empate total sin hundimientos es tablas', () => {
  assert.equal(decideOutcome(score(10, 0), score(10, 0)), 'draw');
});

test('empate exacto de porcentaje y hora es tablas', () => {
  assert.equal(decideOutcome(score(10, 4, 500), score(10, 4, 500)), 'draw');
});

test('sin jugadores en un bando no hay batalla', () => {
  assert.equal(decideOutcome(score(0, 0), score(10, 3)), 'none');
  assert.equal(decideOutcome(score(10, 3), score(0, 0)), 'none');
});

test('bando contrario', () => {
  assert.equal(otherSide('A'), 'B');
  assert.equal(otherSide('B'), 'A');
});
