import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LOOK,
  MAX_SHIP_NAME,
  checkShipName,
  defaultShipName,
  isBasicLook,
  isNameClean,
} from './ship.ts';

test('nombre válido se limpia de espacios', () => {
  assert.deepEqual(checkShipName('  HMS   Pickle '), {
    ok: true,
    name: 'HMS Pickle',
  });
});

test('nombre vacío o demasiado largo', () => {
  assert.deepEqual(checkShipName('   '), { ok: false, reason: 'empty' });
  assert.deepEqual(checkShipName('a'.repeat(MAX_SHIP_NAME + 1)), {
    ok: false,
    reason: 'too_long',
  });
  assert.equal(checkShipName('a'.repeat(MAX_SHIP_NAME)).ok, true);
});

test('filtro de palabrotas, también con sustituciones', () => {
  assert.equal(isNameClean('Black Pearl'), true);
  assert.equal(isNameClean('Fuck Boat'), false);
  assert.equal(isNameClean('sh1t ship'), false);
  assert.equal(isNameClean('f.u.c.k'), false);
  assert.equal(checkShipName('Big Bitch').ok, false);
});

test('palabras cortas solo se bloquean completas', () => {
  assert.equal(isNameClean('Peacock'), true);
  assert.equal(isNameClean('Penelope'), true);
  assert.equal(isNameClean('Dickens'), true);
  assert.equal(isNameClean('Big Cock'), false);
  assert.equal(isNameClean('la-puta'), false);
});

test('el nombre por defecto siempre es válido', () => {
  const name = defaultShipName('jkalasG');
  assert.equal(name, 'SS jkalasG');
  assert.equal(checkShipName(name).ok, true);
  assert.ok(defaultShipName('x'.repeat(40)).length <= MAX_SHIP_NAME);
  assert.equal(checkShipName(defaultShipName('fuckyou')).ok, true);
});

test('el aspecto por defecto es del conjunto básico', () => {
  assert.equal(isBasicLook(DEFAULT_LOOK), true);
  assert.equal(isBasicLook({ ...DEFAULT_LOOK, hull: 'galleon' }), false);
});

import { isLookUnlocked, piecesUnlockedAt, PIECES } from './ship.ts';

test('las piezas básicas están disponibles desde el nivel 1', () => {
  assert.ok(isLookUnlocked(DEFAULT_LOOK, 1));
  assert.ok(!isLookUnlocked({ ...DEFAULT_LOOK, sail: 'striped' }, 1));
  assert.ok(isLookUnlocked({ ...DEFAULT_LOOK, sail: 'striped' }, 2));
  assert.ok(!isLookUnlocked({ ...DEFAULT_LOOK, hull: 'nope' }, 6));
});

test('al subir de nivel se anuncian las piezas nuevas', () => {
  assert.deepEqual(piecesUnlockedAt(2).map((p) => p.id), ['green', 'striped']);
  assert.deepEqual(piecesUnlockedAt(1), []);
  assert.ok(PIECES.color.some((p) => p.id === 'gold' && p.level === 6));
});
