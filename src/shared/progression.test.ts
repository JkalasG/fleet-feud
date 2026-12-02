import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextStreak,
  previousDay,
  rankForXp,
  streakBonus,
  xpForDay,
} from './progression.ts';

test('rangos por XP acumulada', () => {
  assert.equal(rankForXp(0).name, 'Grumete');
  assert.equal(rankForXp(99).name, 'Grumete');
  assert.equal(rankForXp(100).name, 'Marinero');
  assert.equal(rankForXp(599).name, 'Contramaestre');
  assert.equal(rankForXp(600).name, 'Capitán');
  assert.equal(rankForXp(1000).level, 5);
  assert.equal(rankForXp(99999).name, 'Almirante');
});

test('bonus de racha: sin bonus el primer día y tope de 35', () => {
  assert.equal(streakBonus(0), 0);
  assert.equal(streakBonus(1), 0);
  assert.equal(streakBonus(2), 5);
  assert.equal(streakBonus(8), 35);
  assert.equal(streakBonus(30), 35);
});

test('XP de un día completo', () => {
  const xp = xpForDay({
    sinks: 2,
    spySinks: 1,
    survived: true,
    won: true,
    streakDays: 3,
  });
  // 10 + 2*50 + 25 + 30 + 20 + racha(3)=10
  assert.equal(xp, 195);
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
