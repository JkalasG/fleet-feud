import test from 'node:test';
import assert from 'node:assert/strict';
import { getBattle } from './battle.ts';
import { DAY_MS, HOUR_MS } from './context.ts';
import { runDailyCycle, runHourly, type RedditActions } from './daily.ts';
import { joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { shoot } from './shoot.ts';
import { getPlayer } from './join.ts';
import { makeCtx } from './testing.ts';
import { addExtraPolls } from './pollSource.ts';
import { POLLS, pollForDay } from '../../shared/polls.ts';

const fakeReddit = () => {
  const calls = {
    posts: [] as string[],
    comments: [] as { postId: string; text: string }[],
  };
  let failPost = 0;
  let failComment = false;
  let comments: { id: string; author: string; body: string; score: number }[] = [];
  const actions: RedditActions = {
    createPost: async (poll) => {
      if (failPost > 0) {
        failPost--;
        throw new Error('reddit caído');
      }
      calls.posts.push(poll.id);
      return { id: `t3_post${calls.posts.length}` };
    },
    postComment: async (postId, text) => {
      if (failComment) throw new Error('sin permiso');
      calls.comments.push({ postId, text });
    },
    topComments: async () => comments,
    setFlair: async () => undefined,
  };
  return {
    actions,
    calls,
    failNextPosts: (n: number) => (failPost = n),
    failComments: (v: boolean) => (failComment = v),
    setComments: (list: typeof comments) => (comments = list),
  };
};

const TODAY = '2026-12-02';

test('la primera ejecución crea la batalla del día con su encuesta y su post', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  const result = await runDailyCycle(ctx, reddit.actions);

  assert.equal(result.day, TODAY);
  assert.equal(result.closed, null);
  assert.deepEqual(result.created, { day: TODAY, postId: 't3_post1' });

  const battle = await getBattle(ctx, TODAY);
  assert.equal(battle?.status, 'open');
  assert.equal(battle?.pollId, pollForDay(TODAY).id);
  assert.equal(battle?.postId, 't3_post1');
  assert.equal(await ctx.store.get(keys.currentDay), TODAY);
  assert.equal(await ctx.store.get(keys.postDay('t3_post1')), TODAY);
});

test('ejecutarlo otra vez el mismo día no duplica el post', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await runDailyCycle(ctx, reddit.actions);
  const again = await runDailyCycle(ctx, reddit.actions);

  assert.equal(again.created, null);
  assert.equal(reddit.calls.posts.length, 1);
});

test('dos ejecuciones simultáneas publican un solo post', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await Promise.all([
    runDailyCycle(ctx, reddit.actions),
    runDailyCycle(ctx, reddit.actions),
  ]);
  assert.equal(reddit.calls.posts.length, 1);
});

test('al cambiar de día cierra la anterior, comenta el resumen y crea la nueva', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await runDailyCycle(ctx, reddit.actions);

  // Una batalla pequeña: a1 (A) hunde a b1 (B).
  const join = (id: string, side: 'A' | 'B') =>
    joinBattle(ctx, { day: TODAY, userId: id, username: `u_${id}`, side });
  await join('a1', 'A');
  await join('b1', 'B');
  const b1 = await getPlayer(ctx, TODAY, 'b1');
  await shoot(ctx, { day: TODAY, userId: 'a1', cell: { x: b1!.x, y: b1!.y } });

  ctx.clock.now = Date.parse('2026-12-03T00:00:05Z');
  const result = await runDailyCycle(ctx, reddit.actions);

  assert.equal(result.closed?.day, TODAY);
  assert.equal(result.closed?.outcome, 'A');
  assert.equal(result.created?.day, '2026-12-03');

  const old = await getBattle(ctx, TODAY);
  assert.equal(old?.status, 'closed');
  assert.equal(old?.winner, 'A');
  const next = await getBattle(ctx, '2026-12-03');
  assert.equal(next?.status, 'open');
  assert.notEqual(next?.pollId, old?.pollId);
  assert.equal(await ctx.store.get(keys.currentDay), '2026-12-03');

  assert.equal(reddit.calls.comments.length, 1);
  assert.equal(reddit.calls.comments[0]?.postId, 't3_post1');
  assert.match(reddit.calls.comments[0]?.text ?? '', /^⚓ Final:/);
  assert.ok(
    (reddit.calls.comments[0]?.text ?? '').includes(
      `${pollForDay(TODAY).optionA} wins!`
    )
  );
});

test('repetir el cambio de día no vuelve a comentar ni a repartir XP', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await runDailyCycle(ctx, reddit.actions);
  await joinBattle(ctx, { day: TODAY, userId: 'a1', username: 'u_a1', side: 'A' });

  ctx.clock.now += DAY_MS;
  await runDailyCycle(ctx, reddit.actions);
  await runDailyCycle(ctx, reddit.actions);
  await runHourly(ctx, reddit.actions);

  assert.equal(reddit.calls.comments.length, 1);
  assert.equal(await ctx.store.hGet(keys.ship('a1'), 'played'), '1');
  assert.equal(reddit.calls.posts.length, 2);
});

test('si Reddit falla al crear el post se puede reintentar', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  reddit.failNextPosts(1);

  await assert.rejects(runDailyCycle(ctx, reddit.actions), /reddit caído/);
  assert.equal(await getBattle(ctx, TODAY), null);

  const retry = await runDailyCycle(ctx, reddit.actions);
  assert.equal(retry.created?.day, TODAY);
  assert.equal(reddit.calls.posts.length, 1);
});

test('si falla el comentario la batalla nueva se crea igual y el comentario se reintenta', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await runDailyCycle(ctx, reddit.actions);

  reddit.failComments(true);
  ctx.clock.now += DAY_MS;
  const first = await runDailyCycle(ctx, reddit.actions);
  assert.equal(first.created?.day, '2026-12-03');
  assert.equal(reddit.calls.comments.length, 0);

  reddit.failComments(false);
  ctx.clock.now += HOUR_MS;
  await runHourly(ctx, reddit.actions);
  assert.equal(reddit.calls.comments.length, 1);
});

test('una encuesta forzada por moderadores sustituye a la de la lista', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  const forced = POLLS.find((p) => p.id !== pollForDay(TODAY).id)!;
  await ctx.store.set(keys.pollOverride(TODAY), forced.id);

  await runDailyCycle(ctx, reddit.actions);
  assert.equal((await getBattle(ctx, TODAY))?.pollId, forced.id);
});

test('una encuesta forzada desconocida se ignora', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await ctx.store.set(keys.pollOverride(TODAY), 'no-existe');
  await runDailyCycle(ctx, reddit.actions);
  assert.equal((await getBattle(ctx, TODAY))?.pollId, pollForDay(TODAY).id);
});

test('la tarea horaria recupera el día si falló la diaria y refresca el bonus', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  const result = await runHourly(ctx, reddit.actions);
  assert.equal(result.created?.day, TODAY);

  const stored = await ctx.store.hGet(keys.battle(TODAY), 'bonus');
  assert.ok(stored);
  assert.equal(JSON.parse(stored).slot, Math.floor(ctx.now() / HOUR_MS));
});

const nextDay = async (ctx: ReturnType<typeof makeCtx>): Promise<void> => {
  ctx.clock.now += DAY_MS;
};

test('la propuesta más votada de la comunidad se convierte en la encuesta del día siguiente', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await runDailyCycle(ctx, reddit.actions);
  reddit.setComments([
    { id: 'a', author: 'ana', body: 'Cats vs Dogs', score: 5 },
    { id: 'b', author: 'bo', body: '🍕 Pizza vs 🌮 Tacos', score: 9 },
    { id: 'c', author: 'cy', body: 'Tea vs Coffee', score: 1 },
  ]);
  await nextDay(ctx);
  await runDailyCycle(ctx, reddit.actions);
  const battle = await getBattle(ctx, '2026-12-03');
  assert.equal(battle?.question, 'Pizza or Tacos?');
  assert.equal(battle?.suggestedBy, 'bo');
});

test('sin votos suficientes, con formato raro o de un usuario excluido, se usa la rotación', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await runDailyCycle(ctx, reddit.actions);
  await ctx.store.hSet(keys.banned, { 'name:ana': '1' });
  reddit.setComments([
    { id: 'a', author: 'Ana', body: 'Cats vs Dogs', score: 50 },
    { id: 'b', author: 'bo', body: 'I like turtles', score: 50 },
    { id: 'c', author: 'cy', body: 'Tea vs Coffee', score: 2 },
  ]);
  await nextDay(ctx);
  await runDailyCycle(ctx, reddit.actions);
  const battle = await getBattle(ctx, '2026-12-03');
  assert.equal(battle?.pollId, pollForDay('2026-12-03').id);
  assert.equal(battle?.suggestedBy, '');
});

test('la pregunta forzada por moderadores manda sobre la comunidad', async () => {
  const ctx = makeCtx();
  const reddit = fakeReddit();
  await runDailyCycle(ctx, reddit.actions);
  reddit.setComments([{ id: 'a', author: 'ana', body: 'Cats vs Dogs', score: 50 }]);
  await ctx.store.set(keys.pollOverride('2026-12-03'), POLLS[3]!.id);
  await nextDay(ctx);
  await runDailyCycle(ctx, reddit.actions);
  assert.equal((await getBattle(ctx, '2026-12-03'))?.pollId, POLLS[3]!.id);
});

test('las preguntas añadidas por moderadores entran en la rotación', async () => {
  const ctx = makeCtx();
  await addExtraPolls(ctx, [
    { id: 'mod-0', question: 'Best season?', optionA: 'Summer', optionB: 'Winter', emojiA: '☀️', emojiB: '❄️' },
  ]);
  const seen = new Set<string>();
  const reddit = fakeReddit();
  for (let i = 0; i < POLLS.length + 1; i += 1) {
    await runDailyCycle(ctx, reddit.actions);
    const day = new Date(ctx.now()).toISOString().slice(0, 10);
    seen.add((await getBattle(ctx, day))?.pollId ?? '');
    await nextDay(ctx);
  }
  assert.ok(seen.has('mod-0'));
});
