// Vista previa local: simula el servidor con datos fijos para revisar el aspecto sin Reddit.
// Uso: ?mode=2d|3d&lang=en|es&view=enemy|mine|poll&act=shoot|move
const q = new URLSearchParams(location.search);
localStorage.setItem('fleet-feud:mode', q.get('mode') ?? '3d');
localStorage.setItem('fleet-feud:lang', q.get('lang') ?? 'en');
// ?theme=lava|archipelago|canyon|atoll|graveyard elige el mapa de fondo (también se cambia con el botón 🗺️).
localStorage.setItem('fleet-feud:map', q.get('theme') ?? 'lava');
for (const k of ['aim', 'mine', 'after-shot', 'spy']) localStorage.setItem(`fleet-feud:hint:${k}`, '1');

const now = Date.now();
const battle = {
  day: '2026-12-02', question: 'Pineapple on pizza?', optionA: 'Pineapple', optionB: 'No Pineapple',
  emojiA: '🍍', emojiB: '🚫', suggestedBy: '', status: 'open', endsAt: now + 5 * 3600e3,
  // ?size=N cambia el tamaño del tablero (15 a 64) para revisar cómo se adapta el paisaje.
  countA: 7, countB: 6, sizeA: Number(q.get('size') ?? 15), sizeB: Number(q.get('size') ?? 15), percentA: 16, percentB: 33, winner: '',
};
const joined = q.get('view') !== 'poll';
const state = {
  now, battle,
  me: joined ? {
    side: 'A', username: 'jkalasG', shipName: 'SS jkalasG', cell: { x: 4, y: 5 }, alive: true,
    actionReady: true, nextActionAt: now + 14 * 60e3 + 22e3, canMove: true, spottedAt: null, sinks: 1, spySinks: 0,
    hp: Number(q.get('hp') ?? 11), maxHp: 15, shots: Number(q.get('shots') ?? 2), maxShots: 3, damageDealt: 9,
    shotShape: 'single', spyShape: 'single', bonusRatio: 1,
  } : null,
  ship: joined ? { name: 'SS jkalasG', look: { hull: 'sloop', color: 'purple', sail: 'square', flag: 'plain' }, xp: Number(q.get('xp') ?? 40), streak: 1, played: 3, wins: 1 } : null,
  enemy: joined ? {
    shots: [
      { x: 2, y: 2, result: 'water', by: 'a', at: now }, { x: 3, y: 2, result: 'water', by: 'a', at: now },
      { x: 8, y: 6, result: 'water', by: 'a', at: now }, { x: 6, y: 9, result: 'water', by: 'a', at: now },
      { x: 7, y: 3, result: 'hit', by: 'jkalasG', at: now, hp: 9, ship: { username: 'Kraken', name: 'Sea Wolf' } },
      { x: 5, y: 7, result: 'hit', by: 'b', at: now, hp: 0, ship: { username: 'Mariner', name: 'Lucky Gull' } },
      { x: 3, y: 5, result: 'hit', by: 'b', at: now, hp: 3, ship: { username: 'Nomad', name: 'Dusk Runner' } },
    ],
    spotted: [{ x: 9, y: 9, at: now, ship: { username: 'Corsair', name: 'Iron Tide' } }],
    scanned: [{ x: 10, y: 1, at: now }, { x: 10, y: 2, at: now }],
  } : null,
  mine: joined ? {
    shots: [{ x: 1, y: 1, result: 'water', by: 'x', at: now }, { x: 6, y: 6, result: 'hit', by: 'x', at: now, hp: 0 }, { x: 4, y: 5, result: 'hit', by: 'x', at: now, hp: 11 }],
    allies: [{ x: 2, y: 8, alive: true, hp: 15 }, { x: 9, y: 4, alive: true, hp: 6 }, { x: 6, y: 6, alive: false, hp: 0 }, { x: 10, y: 10, alive: true, hp: 2 }],
  } : null,
  result: null,
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const realFetch = window.fetch.bind(window);
window.fetch = async (url, init) => {
  const path = String(url);
  if (!path.startsWith('/api/game')) return realFetch(url, init);
  const body = init?.body ? JSON.parse(init.body) : {};
  if (path.endsWith('/state')) return json({ type: 'state', state });
  if (path.endsWith('/shoot')) {
    // ?water=1 fuerza que el disparo caiga al agua (para revisar ese caso).
    const hit = q.get('water') ? false : body.x === 7 && body.y === 3 ? false : (body.x + body.y) % 3 === 0;
    const damage = Number(body.damage ?? 1);
    window.__lastShot = { ...body, mode: document.querySelector('.thermo')?.dataset.mode };
    // Un barco ya tocado (7,3) pierde vida; el resto se hunde de un golpe para simplificar el mock.
    const old = state.enemy.shots.find((s) => s.x === body.x && s.y === body.y && s.result === 'hit' && s.hp > 0);
    const hp = old ? Math.max(0, old.hp - damage) : 0;
    if (old) old.hp = hp;
    else state.enemy.shots.push({ x: body.x, y: body.y, result: hit ? 'hit' : 'water', by: 'jkalasG', at: Date.now(), ...(hit ? { hp: 0 } : {}) });
    if (old) return json({ type: 'shoot', cells: [{ x: body.x, y: body.y, result: 'hit', damage, hp }], skipped: 0,
      sunk: hp === 0 ? [{ username: 'Kraken', shipName: 'Sea Wolf', x: body.x, y: body.y }] : [], nextActionAt: Date.now() + 1000, battleOver: null, state });
    return json({ type: 'shoot', cells: [{ x: body.x, y: body.y, result: hit ? 'hit' : 'water', ...(hit ? { damage, hp: 0 } : {}) }], skipped: 0,
      sunk: hit ? [{ username: 'Barnacle', shipName: 'Storm Chaser', x: body.x, y: body.y }] : [], nextActionAt: Date.now() + 1000, battleOver: null, state });
  }
  if (path.endsWith('/move')) {
    const from = state.me.cell; state.me.cell = { x: body.x, y: body.y };
    return json({ type: 'move', from, to: state.me.cell, state });
  }
  if (path.endsWith('/leaderboard')) return json({ type: 'leaderboard', board: { day: battle.day,
    gunners: { rows: [{ rank: 1, username: 'jkalasG', shipName: 'SS jkalasG', side: 'A', score: 3 }], total: 1, me: { rank: 1, score: 3 } },
    spies: { rows: [], total: 0, me: null }, survivors: { rows: [], total: 0, me: null } } });
  return json({ status: 'error', code: 'x', message: 'x' }, 400);
};

// Acciones automáticas para capturas.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(1500);
  const act = q.get('act');
  const canvas = document.querySelector('.board-wrap canvas, .scene-wrap canvas');
  // ?view=mine entra en el modo de mover el barco (los dos mares están siempre a la vista).
  if (q.get('view') === 'mine') document.querySelector('.ship-panel .fire')?.click();
  // ?zoom=N pulsa N veces el botón de acercar (para revisar los barcos de cerca).
  for (let i = 0; i < Number(q.get('zoom') ?? 0); i += 1) document.querySelector('.sea-controls button')?.click();
  if (act && canvas) {
    const rect = canvas.getBoundingClientRect();
    const px = rect.width / 12;
    const click = (cx, cy) => { for (const type of ['pointerdown', 'pointerup', 'click']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: rect.left + (cx + 0.5) * px, clientY: rect.top + (cy + 0.5) * px, pointerId: 1 })); };
    if (act === 'shoot') { click(3, 6); await sleep(300); document.querySelector('.fire')?.click(); }
  }
})();
window.addEventListener('error', (e) => { const p = document.createElement('pre'); p.id = 'err'; p.textContent = String(e.message) + ' @' + e.filename + ':' + e.lineno; document.body.append(p); });
window.addEventListener('unhandledrejection', (e) => { const p = document.createElement('pre'); p.id = 'err'; p.textContent = 'rej ' + String(e.reason && (e.reason.stack || e.reason)); document.body.append(p); });
for (const level of ['error', 'warn']) { const orig = console[level].bind(console); console[level] = (...a) => { orig(...a); const p = document.createElement('pre'); p.id = 'err'; p.textContent = level + ': ' + a.map(String).join(' '); document.body.append(p); }; }
// Práctica: ?act=practice abre el modo; ?act=practice-shoot además dispara varias veces.
(async () => {
  const act = q.get('act') ?? '';
  if (!act.startsWith('practice')) return;
  for (let i = 0; i < 40; i += 1) {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('👻'));
    if (b) { b.click(); break; }
    await sleep(250);
  }
  await sleep(800);
  document.querySelector('.hint-ok')?.click();
  if (act !== 'practice-shoot') return;
  for (let i = 0; i < 4; i += 1) {
    const canvas = document.querySelector('.board-wrap canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = rect.width / 10;
    for (const type of ['pointerdown', 'pointerup', 'click']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: rect.left + (i * 2 + 0.5) * px, clientY: rect.top + (i + 0.5) * px, pointerId: 1 }));
    await sleep(200);
    document.querySelector('.fire')?.click();
    document.title += ' s' + i + '@' + Math.round(performance.now());
    await sleep(1800);
    document.title += ' e' + i + ':' + (document.querySelector('.fire')?.textContent ?? '?');
  }
})();
