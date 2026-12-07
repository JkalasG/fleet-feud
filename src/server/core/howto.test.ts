import assert from 'node:assert/strict';
import { test } from 'node:test';
import { howToComment } from './howto.ts';

test('el comentario de ayuda usa las reglas vigentes', () => {
  const text = howToComment();
  assert.match(text, /15 HP/);
  assert.match(text, /up to 3 shots/);
  assert.match(text, /every 20 minutes/);
  assert.match(text, /midnight UTC/);
});
