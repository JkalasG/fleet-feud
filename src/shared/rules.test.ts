import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAND_SIZES,
  bandAt,
  damageAt,
  DAMAGE_SCALE,
  hpLeft,
  isDamage,
  MAX_DAMAGE,
  MAX_HP,
  MAX_SHOTS,
  nextShotSlotAt,
  SHOT_RECHARGE_MS,
  shotSlotAt,
  THERMOMETER_PERIOD_MS,
  thermometerPosition,
  usableShotSlots,
} from './rules.ts';

test('los barcos tienen 15 de vida y nunca bajan de 0', () => {
  assert.equal(MAX_HP, 15);
  assert.equal(hpLeft(0), 15);
  assert.equal(hpLeft(4), 11);
  assert.equal(hpLeft(15), 0);
  assert.equal(hpLeft(23), 0);
});

test('la escala del termómetro es 1, 2, 3, 4, 5, 4, 3, 2, 1', () => {
  assert.deepEqual([...DAMAGE_SCALE], [1, 2, 3, 4, 5, 4, 3, 2, 1]);
  assert.equal(Math.max(...DAMAGE_SCALE), MAX_DAMAGE);
});

test('solo valen daños enteros de 1 a 5', () => {
  for (const ok of [1, 2, 3, 4, 5]) assert.equal(isDamage(ok), true);
  for (const bad of [0, 6, -1, 2.5, Number.NaN, Infinity, '3', null, undefined]) {
    assert.equal(isDamage(bad), false);
  }
});

test('las franjas del termómetro son más grandes cuanto menos daño dan', () => {
  assert.equal(BAND_SIZES.length, DAMAGE_SCALE.length);
  const half = (DAMAGE_SCALE.length - 1) / 2;
  BAND_SIZES.forEach((size, index) => {
    // Simétrica: arriba y abajo miden lo mismo.
    assert.equal(size, BAND_SIZES[BAND_SIZES.length - 1 - index]);
    // Del extremo al centro cada franja es más pequeña (o igual) que la anterior, y la del 5 es la menor.
    if (index > 0 && index <= half) assert.ok(size <= (BAND_SIZES[index - 1] ?? 0));
  });
  assert.equal(Math.min(...BAND_SIZES), BAND_SIZES[half]);
  assert.equal(Math.max(...BAND_SIZES), BAND_SIZES[0]);
});

test('cada franja del termómetro da su número, de arriba abajo, según su tamaño', () => {
  const total = BAND_SIZES.reduce((sum, size) => sum + size, 0);
  let start = 0;
  DAMAGE_SCALE.forEach((expected, index) => {
    const size = BAND_SIZES[index] ?? 0;
    const middle = (start + size / 2) / total;
    assert.equal(damageAt(middle), expected);
    assert.equal(bandAt(middle), index);
    // Justo dentro de los dos bordes de la franja sigue siendo ella.
    assert.equal(bandAt((start + 0.01) / total), index);
    assert.equal(bandAt((start + size - 0.01) / total), index);
    start += size;
  });
  // Los extremos caen en la primera y la última franja, no fuera de la escala.
  assert.equal(damageAt(0), 1);
  assert.equal(damageAt(1), 1);
  assert.equal(damageAt(-0.5), 1);
  assert.equal(damageAt(1.5), 1);
  assert.equal(damageAt(0.5), 5);
});

test('el indicador baja y sube sin parar', () => {
  const quarter = THERMOMETER_PERIOD_MS / 4;
  assert.equal(thermometerPosition(0), 0);
  assert.equal(thermometerPosition(quarter), 0.5);
  assert.equal(thermometerPosition(2 * quarter), 1);
  assert.equal(thermometerPosition(3 * quarter), 0.5);
  assert.equal(thermometerPosition(4 * quarter), 0);
  // Vuelve a empezar y también acepta tiempos negativos.
  assert.equal(thermometerPosition(5 * quarter), 0.5);
  assert.equal(thermometerPosition(-quarter), 0.5);
  for (let ms = 0; ms < 3 * THERMOMETER_PERIOD_MS; ms += 37) {
    const position = thermometerPosition(ms);
    assert.ok(position >= 0 && position <= 1);
  }
});

test('se guardan como mucho 3 disparos y llega uno nuevo cada 20 minutos desde que se entra', () => {
  const joined = Date.parse('2026-12-02T10:30:00Z');
  assert.equal(MAX_SHOTS, 3);
  assert.equal(SHOT_RECHARGE_MS, 20 * 60_000);
  assert.equal(shotSlotAt(joined, joined), 0);
  assert.equal(shotSlotAt(joined, joined + SHOT_RECHARGE_MS - 1), 0);
  assert.equal(shotSlotAt(joined, joined + SHOT_RECHARGE_MS), 1);
  assert.equal(shotSlotAt(joined, joined + 5 * SHOT_RECHARGE_MS + 1), 5);
  // Un reloj atrasado no da huecos negativos.
  assert.equal(shotSlotAt(joined, joined - 1), 0);

  // Al entrar ya tiene tres cargados (los huecos −2, −1 y 0).
  assert.deepEqual(usableShotSlots(0), [-2, -1, 0]);
  assert.deepEqual(usableShotSlots(5), [3, 4, 5]);

  assert.equal(nextShotSlotAt(joined, joined), joined + SHOT_RECHARGE_MS);
  assert.equal(nextShotSlotAt(joined, joined + SHOT_RECHARGE_MS), joined + 2 * SHOT_RECHARGE_MS);
});
