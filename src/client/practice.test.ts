import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRACTICE_SIZE } from '../shared/practice.ts';
import { startPractice } from './practice.ts';

test('una partida de práctica completa termina con un resultado y estados coherentes', async () => {
  const session = startPractice(null);
  let over: 'A' | 'B' | null = null;
  for (let x = 0; x < PRACTICE_SIZE && !over; x += 1) {
    for (let y = 0; y < PRACTICE_SIZE && !over; y += 1) {
      const state = session.state();
      if (!state.me?.alive) {
        // Hundido: el espía puede escanear.
        const scan = await session.api.spy({ x, y });
        assert.ok(scan.scanned > 0);
        over = scan.state.battle.winner === '' ? null : (scan.state.battle.winner === 'A' ? 'A' : 'B');
        continue;
      }
      try {
        const response = await session.api.shoot({ x, y });
        over = response.battleOver === 'A' || response.battleOver === 'B' ? response.battleOver : null;
      } catch {
        // Casilla ya disparada por un aliado: se salta.
      }
    }
  }
  assert.ok(over === 'A' || over === 'B');
  assert.equal(session.summary().outcome, over);
  assert.equal(session.state().battle.status, 'closed');
});

test('dos partidas seguidas nunca repiten la colocación de ninguno de los dos equipos', () => {
  const key = (state: ReturnType<ReturnType<typeof startPractice>['state']>): string =>
    JSON.stringify([state.me?.cell, state.mine?.allies]);
  let previous = key(startPractice(null).state());
  for (let i = 0; i < 100; i += 1) {
    const next = key(startPractice(null).state());
    assert.notEqual(next, previous);
    previous = next;
  }
});
