import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areaCells,
  cellKey,
  cellLabel,
  inBounds,
  MAX_SEA_SIZE,
  MIN_SEA_SIZE,
  parseCellKey,
  parseCellLabel,
  seaSizeFor,
  SHAPES,
} from './sea.ts';

test('el mar mide 15×15 hasta con 15 barcos', () => {
  assert.equal(MIN_SEA_SIZE, 15);
  assert.equal(seaSizeFor(0), 15);
  assert.equal(seaSizeFor(1), 15);
  assert.equal(seaSizeFor(15), 15);
});

test('a partir de 15 barcos el mar crece una casilla de lado por barco', () => {
  assert.equal(seaSizeFor(16), 16);
  assert.equal(seaSizeFor(17), 17);
  assert.equal(seaSizeFor(40), 40);
  for (let ships = 15; ships < 63; ships += 1) {
    assert.equal(seaSizeFor(ships + 1) - seaSizeFor(ships), 1);
  }
});

test('el mar nunca pasa del tope', () => {
  assert.equal(seaSizeFor(MAX_SEA_SIZE), MAX_SEA_SIZE);
  assert.equal(seaSizeFor(MAX_SEA_SIZE + 1), MAX_SEA_SIZE);
  assert.equal(seaSizeFor(1000), MAX_SEA_SIZE);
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
  assert.equal(inBounds({ x: 0, y: 0 }, MIN_SEA_SIZE), true);
  assert.equal(inBounds({ x: 14, y: 14 }, MIN_SEA_SIZE), true);
  assert.equal(inBounds({ x: 15, y: 0 }, MIN_SEA_SIZE), false);
  assert.equal(inBounds({ x: -1, y: 0 }, MIN_SEA_SIZE), false);
  assert.equal(inBounds({ x: 1.5, y: 0 }, MIN_SEA_SIZE), false);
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
  const corner = areaCells({ x: 0, y: 0 }, 'square3', MIN_SEA_SIZE);
  assert.equal(corner.length, 4);
  const centre = areaCells({ x: 5, y: 5 }, 'diamond13', MIN_SEA_SIZE);
  assert.equal(centre.length, 13);
  const keys = new Set(centre.map(cellKey));
  assert.equal(keys.size, 13); // sin repetidas
});
