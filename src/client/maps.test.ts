import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMapUnlocked, mapOfDay, playerMap } from './maps.ts';
import { SCENE_THEMES } from './seaView.ts';

const NEW = { level: 1, played: 0, damageToday: 0 };

test('cada día toca un mapa distinto al anterior y en cinco días salen todos', () => {
  const days = [1, 2, 3, 4, 5, 6].map((d) => mapOfDay(`2026-12-0${d}`));
  assert.equal(new Set(days.slice(0, 5)).size, SCENE_THEMES.length);
  days.slice(1).forEach((theme, index) => assert.notEqual(theme, days[index]));
});

test('un jugador nuevo no tiene mapas; el primer impacto abre solo el archipiélago', () => {
  assert.deepEqual(SCENE_THEMES.filter((theme) => isMapUnlocked(theme, NEW)), []);
  assert.deepEqual(SCENE_THEMES.filter((theme) => isMapUnlocked(theme, { ...NEW, damageToday: 1 })), ['archipelago']);
  assert.equal(SCENE_THEMES.filter((theme) => isMapUnlocked(theme, { ...NEW, level: 6 })).length, SCENE_THEMES.length);
});

test('un mapa bloqueado no se puede forzar: se ve el del día', () => {
  assert.equal(playerMap('2026-12-08', 'lava', NEW), mapOfDay('2026-12-08'));
  assert.equal(playerMap('2026-12-08', 'lava', { ...NEW, level: 6 }), 'lava');
  assert.equal(playerMap('2026-12-08', null, NEW), mapOfDay('2026-12-08'));
});
