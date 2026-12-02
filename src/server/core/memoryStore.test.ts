import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from './memoryStore.ts';

test('hSetNX solo escribe la primera vez', async () => {
  const store = createMemoryStore();
  assert.equal(await store.hSetNX('h', 'a', '1'), 1);
  assert.equal(await store.hSetNX('h', 'a', '2'), 0);
  assert.equal(await store.hGet('h', 'a'), '1');
});

test('dos reservas simultáneas de la misma casilla: solo gana una', async () => {
  const store = createMemoryStore();
  const results = await Promise.all([
    store.hSetNX('occ', '3,4', 'u1'),
    store.hSetNX('occ', '3,4', 'u2'),
  ]);
  assert.equal(results[0] + results[1], 1);
});

test('hashes, contadores y borrado', async () => {
  const store = createMemoryStore();
  await store.hSet('p', { a: '1', b: '2' });
  assert.deepEqual(await store.hGetAll('p'), { a: '1', b: '2' });
  assert.equal(await store.hIncrBy('p', 'n', 3), 3);
  assert.equal(await store.hIncrBy('p', 'n', 2), 5);
  await store.hDel('p', ['a']);
  assert.equal(await store.hGet('p', 'a'), undefined);
  await store.del('p');
  assert.deepEqual(await store.hGetAll('p'), {});
});

test('rankings: orden descendente y límite', async () => {
  const store = createMemoryStore();
  await store.zIncrBy('z', 'ana', 2);
  await store.zIncrBy('z', 'bob', 5);
  await store.zIncrBy('z', 'cy', 3);
  await store.zIncrBy('z', 'ana', 2);
  const top2 = await store.zRange('z', 0, 1, { reverse: true, by: 'rank' });
  assert.deepEqual(
    top2.map((e) => `${e.member}:${e.score}`),
    ['bob:5', 'ana:4']
  );
});
