import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextStreak,
  previousDay,
  rankForXp,
  streakPercent,
  xpForDay,
} from './progression.ts';

test('rangos por XP acumulada', () => {
  assert.equal(rankForXp(0).name, 'Deckhand');
  assert.equal(rankForXp(49).name, 'Deckhand');
  assert.equal(rankForXp(50).name, 'Sailor');
  assert.equal(rankForXp(599).name, 'Boatswain');
  assert.equal(rankForXp(600).name, 'Captain');
  assert.equal(rankForXp(1000).level, 5);
  assert.equal(rankForXp(99999).name, 'Admiral');
});

test('racha: nada el primer día, +20 % por día seguido y como mucho el doble', () => {
  assert.equal(streakPercent(0), 0);
  assert.equal(streakPercent(1), 0);
  assert.equal(streakPercent(2), 20);
  assert.equal(streakPercent(6), 100);
  assert.equal(streakPercent(30), 100);
});

test('XP de un día completo', () => {
  const xp = xpForDay({
    sinks: 2,
    spySinks: 1,
    survived: true,
    won: true,
    streakDays: 3,
  });
  // (10 + 2*50 + 25 + 30 + 20) con +40 % por la racha de 3 días
  assert.equal(xp, 259);
});

test('participar sin hacer nada da 10 XP', () => {
  assert.equal(
    xpForDay({
      sinks: 0,
      spySinks: 0,
      survived: false,
      won: false,
      streakDays: 1,
    }),
    10
  );
});

test('día anterior, incluso entre meses y años', () => {
  assert.equal(previousDay('2026-12-02'), '2026-12-01');
  assert.equal(previousDay('2026-12-01'), '2026-11-30');
  assert.equal(previousDay('2027-01-01'), '2026-12-31');
});

test('racha: continúa, se reinicia o no cuenta dos veces', () => {
  assert.equal(nextStreak('2026-12-01', '2026-12-02', 4), 5);
  assert.equal(nextStreak('2026-11-29', '2026-12-02', 4), 1);
  assert.equal(nextStreak(null, '2026-12-02', 0), 1);
  assert.equal(nextStreak('2026-12-02', '2026-12-02', 4), 4);
});
