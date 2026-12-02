import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBattle } from './battle.ts';
import { ghostsShoot, spawnGhosts } from './ghosts.ts';
import { keys } from './keys.ts';
import { makeCtx } from './testing.ts';
import { dayOf } from './context.ts';
import { POLLS } from '../../shared/polls.ts';

test('los fantasmas se unen una sola vez y disparan sin error', async () => {
  const ctx = makeCtx();
  const day = dayOf(ctx.now());
  const poll = POLLS[0];
  assert.ok(poll);
  await createBattle(ctx, { day, poll, postId: 't3_x' });
  assert.equal(await spawnGhosts(ctx, day, 3), 6);
  assert.equal(await spawnGhosts(ctx, day, 3), 0);
  await ghostsShoot(ctx, day);
  assert.equal(Object.keys(await ctx.store.hGetAll(keys.players(day))).length, 6);
});
