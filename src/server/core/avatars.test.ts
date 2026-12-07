import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAvatars } from './avatars.ts';
import type { Leaderboard, LeaderTab } from '../../shared/protocol.ts';

const tab = (...names: string[]): LeaderTab => ({
  rows: names.map((username, index) => ({ rank: index + 1, username, shipName: 'Ship', side: 'A', score: 1 })),
  total: names.length,
  me: null,
});

test('recuerda el avatar y no vuelve a preguntar mientras no caduque', async () => {
  let calls = 0;
  let clock = 0;
  const avatars = createAvatars(async () => {
    calls += 1;
    return 'https://i.redd.it/snoovatar/a.png';
  }, () => clock);
  assert.equal(await avatars.get('ana'), 'https://i.redd.it/snoovatar/a.png');
  assert.equal(await avatars.get('ana'), 'https://i.redd.it/snoovatar/a.png');
  assert.equal(calls, 1);
  clock += 61 * 60_000;
  await avatars.get('ana');
  assert.equal(calls, 2);
});

test('sin avatar o con fallo devuelve null y reintenta pasados unos minutos', async () => {
  let calls = 0;
  let clock = 0;
  const avatars = createAvatars(async (name) => {
    calls += 1;
    if (name === 'roto') throw new Error('Reddit no responde');
    return undefined;
  }, () => clock);
  assert.equal(await avatars.get('sin'), null);
  assert.equal(await avatars.get('roto'), null);
  assert.equal(calls, 2);
  await avatars.get('sin');
  assert.equal(calls, 2);
  clock += 6 * 60_000;
  await avatars.get('sin');
  assert.equal(calls, 3);
});

test('consultas simultáneas del mismo usuario comparten una sola llamada', async () => {
  let calls = 0;
  const avatars = createAvatars(async () => {
    calls += 1;
    await Promise.resolve();
    return 'https://i.redd.it/snoovatar/b.png';
  }, () => 0);
  const results = await Promise.all([avatars.get('bea'), avatars.get('bea'), avatars.get('bea')]);
  assert.deepEqual(results, Array(3).fill('https://i.redd.it/snoovatar/b.png'));
  assert.equal(calls, 1);
});

test('los fantasmas no se consultan', async () => {
  let calls = 0;
  const avatars = createAvatars(async () => {
    calls += 1;
    return 'https://i.redd.it/snoovatar/x.png';
  }, () => 0);
  assert.equal(await avatars.get('Kraken_A0'), null);
  assert.equal(calls, 0);
});

test('el ranking recibe el avatar solo en las filas que lo tienen', async () => {
  const avatars = createAvatars(async (name) => (name === 'ana' ? 'https://i.redd.it/snoovatar/a.png' : undefined), () => 0);
  const board: Leaderboard = { day: '2026-12-07', gunners: tab('ana', 'luis'), spies: tab('ana'), survivors: tab('Kraken_B1') };
  const result = await avatars.decorate(board);
  assert.equal(result.gunners.rows[0]?.avatar, 'https://i.redd.it/snoovatar/a.png');
  assert.equal(result.gunners.rows[1]?.avatar, undefined);
  assert.equal(result.spies.rows[0]?.avatar, 'https://i.redd.it/snoovatar/a.png');
  assert.equal(result.survivors.rows[0]?.avatar, undefined);
  // El original no se modifica.
  assert.equal(board.gunners.rows[0]?.avatar, undefined);
});

test('el registro distingue entre "sin avatar", "con avatar" y "consulta fallida"', async () => {
  const lines: string[] = [];
  const avatars = createAvatars(
    async (name) => {
      if (name === 'roto') throw new Error('sin permiso');
      return name === 'ana' ? 'https://i.redd.it/snoovatar/a.png' : undefined;
    },
    () => 0,
    (message) => lines.push(message)
  );
  await avatars.get('ana');
  await avatars.get('sin');
  await avatars.get('roto');
  assert.deepEqual(lines, [
    'Snoovatar de u/ana: https://i.redd.it/snoovatar/a.png',
    'Snoovatar de u/sin: Reddit no devuelve ninguno',
    'Snoovatar de u/roto: la consulta falló (sin permiso)',
  ]);
});
