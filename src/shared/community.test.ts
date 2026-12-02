import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestionLines, parseVersus } from './community.ts';

test('un comentario "A vs B" se convierte en encuesta', () => {
  const poll = parseVersus('Cats vs Dogs', 'c:1', 'ana');
  assert.equal(poll?.question, 'Cats or Dogs?');
  assert.equal(poll?.optionA, 'Cats');
  assert.equal(poll?.suggestedBy, 'ana');
});

test('detecta emojis iniciales y limpia formato', () => {
  const poll = parseVersus('**🍕 Pizza** VS 🌮 Tacos!', 'c:2', 'bo');
  assert.equal(poll?.emojiA, '🍕');
  assert.equal(poll?.optionB, 'Tacos');
  assert.equal(poll?.emojiB, '🌮');
});

test('rechaza lo que no sea una comparación válida', () => {
  for (const body of [
    'I love cats',
    'a vs b vs c',
    'Cats vs cats',
    'Cats vs ' + 'x'.repeat(30),
    'Visit spam.com vs Dogs',
    'Fuck vs Dogs',
    '',
    'Cats vs Dogs and then a very long explanation that goes on and on and on for ages and ages',
  ]) {
    assert.equal(parseVersus(body, 'c:3', 'u'), null, body);
  }
});

test('las preguntas de moderadores se leen una por línea y se devuelven las inválidas', () => {
  const { polls, rejected } = parseQuestionLines(
    'Best season? | ☀️ Summer | ❄️ Winter\nbasura sin barras\nTabs? | Tabs | Tabs',
    'mod'
  );
  assert.equal(polls.length, 1);
  assert.equal(polls[0]?.emojiA, '☀️');
  assert.equal(rejected.length, 2);
});
