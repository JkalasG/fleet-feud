import test from 'node:test';
import assert from 'node:assert/strict';
import { POLLS, dayNumber, pollById, pollForDay } from './polls.ts';

test('hay al menos 15 preguntas con ids únicos y opciones distintas', () => {
  assert.ok(POLLS.length >= 15);
  assert.equal(new Set(POLLS.map((p) => p.id)).size, POLLS.length);
  for (const poll of POLLS) {
    assert.notEqual(poll.optionA, poll.optionB);
    assert.ok(poll.question.length > 0);
  }
});

test('la misma fecha da siempre la misma pregunta', () => {
  assert.equal(pollForDay('2026-12-02').id, pollForDay('2026-12-02').id);
});

test('días seguidos no repiten pregunta', () => {
  assert.notEqual(pollForDay('2026-12-02').id, pollForDay('2026-12-03').id);
});

test('rota por toda la lista', () => {
  const seen = new Set<string>();
  for (let d = 0; d < POLLS.length; d++) {
    const day = new Date(Date.UTC(2026, 11, 1 + d)).toISOString().slice(0, 10);
    seen.add(pollForDay(day).id);
  }
  assert.equal(seen.size, POLLS.length);
});

test('número de día y búsqueda por id', () => {
  assert.equal(dayNumber('1970-01-02'), 1);
  assert.equal(pollById('pineapple')?.optionA, 'Pineapple');
  assert.equal(pollById('nope'), undefined);
});
