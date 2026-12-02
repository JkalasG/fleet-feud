import test from 'node:test';
import assert from 'node:assert/strict';
import { bonusForSide, bonusRatio, tierForRatio } from './bonus.ts';

test('proporción R entre bandos', () => {
  assert.equal(bonusRatio(100, 20), 5);
  assert.equal(bonusRatio(20, 100), 5);
  assert.equal(bonusRatio(10, 10), 1);
  assert.equal(bonusRatio(10, 0), Infinity);
});

test('escalones de la tabla en los límites', () => {
  assert.equal(tierForRatio(1).shot, 'single');
  assert.equal(tierForRatio(1.49).shot, 'single');
  assert.equal(tierForRatio(1.5).shot, 'line3');
  assert.equal(tierForRatio(2.49).shot, 'line3');
  assert.equal(tierForRatio(2.5).shot, 'cross5');
  assert.equal(tierForRatio(3.99).shot, 'cross5');
  assert.equal(tierForRatio(4).shot, 'square3');
  assert.equal(tierForRatio(6.99).shot, 'square3');
  assert.equal(tierForRatio(7).shot, 'diamond13');
  assert.equal(tierForRatio(50).shot, 'diamond13');
});

test('la revelación de espía crece con R', () => {
  assert.equal(tierForRatio(1).spy, 'square3');
  assert.equal(tierForRatio(2).spy, 'bigCross');
  assert.equal(tierForRatio(3).spy, 'square4');
  assert.equal(tierForRatio(5).spy, 'square5');
  assert.equal(tierForRatio(9).spy, 'square5Tips');
});

test('el bando grande siempre dispara a 1 casilla', () => {
  const big = bonusForSide(100, 10);
  assert.equal(big.shot, 'single');
  assert.equal(big.spy, 'square3');
});

test('el bando pequeño recibe el bonus', () => {
  const small = bonusForSide(10, 100);
  assert.equal(small.shot, 'diamond13');
  assert.equal(small.spy, 'square5Tips');
  assert.equal(bonusForSide(20, 100).shot, 'square3'); // R = 5
});

test('con bandos iguales nadie tiene bonus', () => {
  const a = bonusForSide(30, 30);
  assert.equal(a.shot, 'single');
  assert.equal(a.spy, 'square3');
});
