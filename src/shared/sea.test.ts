import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areaCells,
  cellKey,
  cellLabel,
  inBounds,
  parseCellKey,
  parseCellLabel,
  seaSizeFor,
  SHAPES,
} from './sea.ts';

test('el mar mide mínimo 10×10', () => {
  assert.equal(seaSizeFor(0), 10);
  assert.equal(seaSizeFor(1), 10);
  assert.equal(seaSizeFor(16), 10);
});

test('el mar crece con ~6 casillas por barco', () => {
  assert.equal(seaSizeFor(100), 25); // 600 casillas → 25×25
  assert.ok(seaSizeFor(101) >= seaSizeFor(100));
  assert.ok(seaSizeFor(1000) <= 64);
});

test('etiquetas tipo ajedrez', () => {
  assert.equal(cellLabel({ x: 0, y: 0 }), 'A1');
  assert.equal(cellLabel({ x: 5, y: 6 }), 'F7');
  assert.equal(cellLabel({ x: 26, y: 9 }), 'AA10');
  assert.deepEqual(parseCellLabel('f7'), { x: 5, y: 6 });
  assert.deepEqual(parseCellLabel('AA10'), { x: 26, y: 9 });
  assert.equal(parseCellLabel('7F'), null);
  assert.equal(parseCellLabel('A0'), null);
});

test('clave de casilla ida y vuelta', () => {
  assert.equal(cellKey({ x: 3, y: 4 }), '3,4');
  assert.deepEqual(parseCellKey('3,4'), { x: 3, y: 4 });
  assert.equal(parseCellKey('3;4'), null);
  assert.equal(parseCellKey('a,b'), null);
});

test('límites del mar', () => {
  assert.equal(inBounds({ x: 0, y: 0 }, 10), true);
  assert.equal(inBounds({ x: 9, y: 9 }, 10), true);
  assert.equal(inBounds({ x: 10, y: 0 }, 10), false);
  assert.equal(inBounds({ x: -1, y: 0 }, 10), false);
  assert.equal(inBounds({ x: 1.5, y: 0 }, 10), false);
});

test('tamaño de cada forma', () => {
  assert.equal(SHAPES.single.length, 1);
  assert.equal(SHAPES.line3.length, 3);
  assert.equal(SHAPES.cross5.length, 5);
  assert.equal(SHAPES.square3.length, 9);
  assert.equal(SHAPES.diamond13.length, 13);
  assert.equal(SHAPES.bigCross.length, 13);
  assert.equal(SHAPES.square4.length, 16);
  assert.equal(SHAPES.square5.length, 25);
  assert.equal(SHAPES.square5Tips.length, 29);
});

test('las casillas fuera del mar se ignoran', () => {
  const corner = areaCells({ x: 0, y: 0 }, 'square3', 10);
  assert.equal(corner.length, 4);
  const centre = areaCells({ x: 5, y: 5 }, 'diamond13', 10);
  assert.equal(centre.length, 13);
  const keys = new Set(centre.map(cellKey));
  assert.equal(keys.size, 13); // sin repetidas
});
