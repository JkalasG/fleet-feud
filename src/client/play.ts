// Pantallas 3 y 4: batalla en el mar enemigo y "Mi mar" (con mover el barco), más el modo espía.
// El mar (3D o 2D) se crea una sola vez y se reutiliza para las dos pestañas.
import { context, navigateTo } from '@devvit/web/client';
import { errorText, move, shoot, spy } from './api.ts';
import { el, formatClock, formatTimeLeft, toast } from './dom.ts';
import { hint, showRules } from './hints.ts';
import { showLeaderboard } from './leaderboard.ts';
import { showResults } from './results.ts';
import { createSea } from './sea.ts';
import { emptyBoard, type BoardData } from './seaView.ts';
import type { GameState } from '../shared/protocol.ts';
import { areaCells, cellKey, cellLabel, type Cell } from '../shared/sea.ts';
import { rankForXp } from '../shared/progression.ts';

type PlayOptions = {
  initial: GameState;
  /** El estado ha cambiado por una acción del jugador. */
  onState: (state: GameState) => void;
  onEdit: () => void;
  /** Pide el estado al servidor (por ejemplo, al terminar la cuenta atrás). */
  onRefresh: () => Promise<void>;
};

export type Play = {
  element: HTMLElement;
  update: (state: GameState) => void;
  dispose: () => void;
};

type Tab = 'enemy' | 'mine';

const seenOnce = (key: string): boolean => {
  try {
    const name = `fleet-feud:seen:${key}`;
    if (localStorage.getItem(name)) return false;
    localStorage.setItem(name, '1');
    return true;
  } catch {
    return true;
  }
};

const clockTime = (at: number): string =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const modal = (...content: (HTMLElement | string)[]): HTMLElement => {
  const close = el('button', '', 'OK');
  const card = el('div', 'modal-card', ...content, close);
  const overlay = el('div', 'modal', card);
  close.addEventListener('click', () => overlay.remove());
  document.body.append(overlay);
  return overlay;
};

export const createPlay = ({ initial, onState, onEdit, onRefresh }: PlayOptions): Play => {
  let state = initial;
  let offset = initial.now - Date.now();
  let tab: Tab = 'enemy';
  let moveMode = false;
  let selected: Cell | null = null;
  let busy = false;
  let refreshing = false;
  let known = new Set(initial.enemy?.shots.filter((s) => s.result === 'hit').map(cellKey) ?? []);
  let lastTeamToast = 0;
  let pendingTeam = 0;
  let teamTimer: ReturnType<typeof setTimeout> | undefined;

  const sea = createSea((cell) => handleSelect(cell));

  const header = el('div', 'header');
  const banner = el('button', 'banner');
  banner.hidden = true;
  const tabs = el('div', 'tabs');
  const tabEnemy = el('button', 'tab on', '🎯 Enemy sea');
  const tabMine = el('button', 'tab', '⚓ My sea');
  tabs.append(tabEnemy, tabMine);
  const panel = el('div', 'actions');
  const root = el('section', 'battle', header, banner, sea.element, tabs, panel);

  const sizes = (): { mine: number; enemy: number } => {
    const { battle, me } = state;
    return me?.side === 'B'
      ? { mine: battle.sizeB, enemy: battle.sizeA }
      : { mine: battle.sizeA, enemy: battle.sizeB };
  };

  const now = (): number => Date.now() + offset;

  // ---- Datos del mar según la pestaña ----
  const boardData = (): BoardData | null => {
    const { me, enemy, mine, ship } = state;
    if (!me) return null;
    const side = me.side;
    if (tab === 'enemy') {
      const area = selected ? areaCells(selected, me.alive ? me.shotShape : me.spyShape, sizes().enemy) : [];
      return {
        ...emptyBoard(sizes().enemy, side),
        hits: enemy?.shots.filter((s) => s.result === 'hit') ?? [],
        waters: enemy?.shots.filter((s) => s.result === 'water') ?? [],
        spotted: enemy?.spotted ?? [],
        scanned: enemy?.scanned ?? [],
        selected,
        preview: area,
      };
    }
    const incoming = mine?.shots ?? [];
    const allies = mine?.allies ?? [];
    const blocked: Cell[] = moveMode ? [...incoming, ...allies, me.cell] : [];
    return {
      ...emptyBoard(sizes().mine, side),
      hits: incoming.filter((s) => s.result === 'hit'),
      waters: incoming.filter((s) => s.result === 'water'),
      allies,
      mine: me.cell,
      mineColor: ship?.look.color ?? 'blue',
      mineSpotted: me.spottedAt !== null,
      fog: false,
      dim: blocked,
      selected: moveMode ? selected : null,
      preview: moveMode && selected ? [selected] : [],
    };
  };

  const redraw = (): void => {
    const data = boardData();
    if (data) sea.draw(data);
  };

  // ---- Barra superior y aviso de "te han localizado" ----
  const renderHeader = (): void => {
    const { battle, me } = state;
    const open = battle.status === 'open';
    const mineFirst = me?.side !== 'B';
    const left = mineFirst
      ? { symbol: '▲', name: battle.optionA, percent: battle.percentA, cls: 'a' }
      : { symbol: '●', name: battle.optionB, percent: battle.percentB, cls: 'b' };
    const right = mineFirst
      ? { symbol: '●', name: battle.optionB, percent: battle.percentB, cls: 'b' }
      : { symbol: '▲', name: battle.optionA, percent: battle.percentA, cls: 'a' };
    const score = (s: typeof left): HTMLElement =>
      el('div', `score ${s.cls}`, `${s.symbol} ${s.name} ${s.percent}%`);
    const help = el('button', 'mode-toggle secondary', 'ⓘ');
    help.addEventListener('click', showRules);
    const board = el('button', 'mode-toggle secondary', '🏆');
    board.setAttribute('aria-label', 'Leaderboard');
    board.addEventListener('click', () => showLeaderboard(state));
    const toggle = el('button', 'mode-toggle secondary', sea.mode() === '3d' ? '2D' : '3D');
    toggle.addEventListener('click', async () => {
      await sea.setMode(sea.mode() === '3d' ? '2d' : '3d');
    });
    header.replaceChildren(
      el('div', 'scoreboard', score(left), score(right)),
      el(
        'div',
        'header',
        el('span', 'meta', open ? `${formatTimeLeft(battle.endsAt - now())} left` : 'closed'),
        me && !me.alive ? el('span', 'pill', '🕵️ SPY') : '',
        toggle,
        board,
        help
      )
    );
  };
  sea.onModeChange(() => {
    renderHeader();
    redraw();
  });

  const renderBanner = (): void => {
    const { me } = state;
    const spotted = me?.alive && me.spottedAt !== null && state.battle.status === 'open';
    banner.hidden = !spotted;
    if (!spotted || !me || me.spottedAt === null) return;
    banner.textContent = me.canMove
      ? `⚠️ You've been spotted at ${clockTime(me.spottedAt)}! Move →`
      : `⚠️ You've been spotted. No moves left — good luck, captain.`;
  };
  banner.addEventListener('click', () => {
    if (state.me?.canMove) {
      setTab('mine');
      moveMode = true;
      selected = null;
      redraw();
      renderPanel();
    }
  });

  // ---- Panel inferior ----
  const actionButton = el('button', 'fire');
  const status = el('p', 'status');

  const renderEnemyPanel = (): void => {
    const { me, battle } = state;
    if (battle.status === 'closed' || !me) {
      const results = el('button', 'fire', '🏆 See results');
      results.addEventListener('click', () => showResults(state));
      panel.replaceChildren(results);
      return;
    }
    const rivals = me.side === 'A' ? battle.countB : battle.countA;
    if (rivals === 0) {
      const share = el('button', 'secondary', '🔗 Share this post');
      share.addEventListener('click', async () => {
        const url = context.postId
          ? `https://www.reddit.com/comments/${context.postId.replace('t3_', '')}`
          : window.location.href;
        try {
          await navigator.clipboard.writeText(url);
          toast('Link copied! Invite a friend 🚢');
        } catch {
          toast(url);
        }
      });
      panel.replaceChildren(el('p', 'status', 'Waiting for the other side… Invite a friend!'), share);
      return;
    }
    const spying = !me.alive;
    const shape = spying ? me.spyShape : me.shotShape;
    const cells = selected ? areaCells(selected, shape, sizes().enemy).length : 0;
    const target = selected ? cellLabel(selected) : '';
    actionButton.className = `fire ${spying ? 'spy' : me.side === 'A' ? 'a' : 'b'}`;
    if (busy) {
      actionButton.disabled = true;
      actionButton.textContent = '…';
      status.textContent = '';
    } else if (!me.actionReady) {
      actionButton.disabled = true;
      actionButton.textContent = `⏱ Next ${spying ? 'scan' : 'shot'} in ${formatClock(me.nextActionAt - now())}`;
      status.textContent = '';
    } else if (!selected) {
      actionButton.disabled = true;
      actionButton.textContent = spying ? 'Tap a square to scan' : 'Tap a square to aim';
      status.textContent = '';
    } else {
      actionButton.disabled = false;
      const extra = cells > 1 ? ` · ${cells} cells` : '';
      actionButton.textContent = spying ? `🕵️ SCAN AROUND ${target}` : `🎯 FIRE AT ${target}${extra}`;
      status.textContent = '';
    }
    panel.replaceChildren(status, actionButton);
  };

  const renderMinePanel = (): void => {
    const { me, ship } = state;
    if (!me) {
      panel.replaceChildren();
      return;
    }
    const rank = rankForXp(ship?.xp ?? 0);
    let condition = `🟢 Afloat at ${cellLabel(me.cell)}`;
    let danger = false;
    if (!me.alive) condition = `💀 Sunk — you're now a spy`;
    else if (me.spottedAt !== null) {
      condition = `⚠️ Spotted at ${clockTime(me.spottedAt)} — move now!`;
      danger = true;
    }
    const moveButton = el('button', 'fire a');
    const open = state.battle.status === 'open';
    if (moveMode) {
      moveButton.textContent = selected ? `Move to ${cellLabel(selected)} (1 left today)` : 'Tap a free square';
      moveButton.disabled = !selected || busy;
    } else {
      moveButton.textContent = me.canMove ? '🔀 MOVE SHIP' : '🔀 No moves left today';
      moveButton.disabled = !me.canMove || !open;
    }
    moveButton.addEventListener('click', moveClick);
    const edit = el('button', 'secondary', moveMode ? 'Cancel' : '✏️ Edit');
    edit.addEventListener('click', () => {
      if (moveMode) {
        moveMode = false;
        selected = null;
        redraw();
        renderPanel();
      } else {
        onEdit();
      }
    });
    panel.replaceChildren(
      el(
        'div',
        'ship-card',
        el('strong', '', `⚓ ${ship?.name ?? me.shipName} · Rank ${rank.level}`),
        el('span', danger ? 'danger' : '', condition),
        el('span', '', `Moves left today: ${me.canMove ? 1 : 0} · Sunk: ${me.sinks + me.spySinks}`),
        el('div', 'row', moveButton, edit)
      )
    );
  };

  function renderPanel(): void {
    if (tab === 'enemy') renderEnemyPanel();
    else renderMinePanel();
  }

  function setTab(next: Tab): void {
    tab = next;
    selected = null;
    moveMode = false;
    tabEnemy.classList.toggle('on', next === 'enemy');
    tabMine.classList.toggle('on', next === 'mine');
    redraw();
    renderPanel();
    if (next === 'mine') {
      hint('mine', 'This is your ship. If an enemy spy spots you, move it!');
    }
  }
  tabEnemy.addEventListener('click', () => setTab('enemy'));
  tabMine.addEventListener('click', () => setTab('mine'));

  // ---- Selección en el mar ----
  function handleSelect(cell: Cell): void {
    if (busy || !state.me) return;
    if (tab === 'mine') {
      if (!moveMode) return;
      const blocked = new Set([...(state.mine?.shots ?? []), ...(state.mine?.allies ?? []), state.me.cell].map(cellKey));
      if (blocked.has(cellKey(cell))) {
        toast("That square isn't free");
        return;
      }
    }
    selected = cell;
    redraw();
    renderPanel();
  }

  // ---- Acciones ----
  const apply = (next: GameState): void => {
    offset = next.now - Date.now();
    state = next;
    onState(next);
    render();
  };

  const showSunk = (username: string, shipName: string): void => {
    const brag = el('button', 'secondary', 'Brag in comments');
    brag.addEventListener('click', () => {
      if (context.postId) navigateTo(`https://www.reddit.com/comments/${context.postId.replace('t3_', '')}`);
    });
    modal(el('h3', '', '💥 Direct hit!'), el('p', '', `You sank the ${shipName} of u/${username}!`), brag);
  };

  actionButton.addEventListener('click', async () => {
    const me = state.me;
    if (!selected || !me || busy) return;
    const cell = selected;
    busy = true;
    renderPanel();
    try {
      if (me.alive) {
        const response = await shoot(cell);
        await sea.play({ kind: 'shot', cells: response.cells });
        selected = null;
        apply(response.state);
        if (response.cells.some((c) => c.result === 'hit')) navigator.vibrate?.(60);
        hint('after-shot', 'Check back in an hour for your next shot ⏱');
        const first = response.sunk[0];
        if (first) showSunk(first.username, first.shipName);
        else {
          const hits = response.cells.filter((c) => c.result === 'hit').length;
          toast(hits > 0 ? `💥 ${hits} hit${hits > 1 ? 's' : ''}` : `💧 Miss at ${cellLabel(cell)}`);
        }
        if (response.battleOver) setTimeout(() => showResults(state), 800);
      } else {
        const response = await spy(cell);
        await sea.play({ kind: 'scan', cells: areaCells(cell, me.spyShape, sizes().enemy) });
        selected = null;
        apply(response.state);
        toast(
          response.spotted.length > 0
            ? `🕵️ Spotted ${response.spotted.length} ship${response.spotted.length > 1 ? 's' : ''}! Your team can see them now.`
            : '🕵️ Area clear. No ships here.'
        );
      }
    } catch (error) {
      toast(errorText(error));
      selected = null;
      await onRefresh();
    } finally {
      busy = false;
      renderPanel();
    }
  });

  async function moveClick(): Promise<void> {
    const me = state.me;
    if (!me || busy) return;
    if (!moveMode) {
      moveMode = true;
      selected = null;
      redraw();
      renderPanel();
      return;
    }
    if (!selected) return;
    const to = selected;
    busy = true;
    renderPanel();
    try {
      const response = await move(to);
      await sea.play({ kind: 'move', from: response.from, to: response.to });
      moveMode = false;
      selected = null;
      apply(response.state);
      toast(`Moved to ${cellLabel(response.to)}. Enemy intel on ${cellLabel(response.from)} is now useless 😏`);
    } catch (error) {
      toast(errorText(error));
      await onRefresh();
    } finally {
      busy = false;
      renderPanel();
    }
  }

  // ---- Actividad del equipo: como mucho un aviso cada 5 s, agrupados ----
  const flushTeam = (): void => {
    teamTimer = undefined;
    if (pendingTeam === 0) return;
    toast(pendingTeam === 1 ? '▲ Your team sank a ship' : `▲ ${pendingTeam} ships sunk by your team`);
    pendingTeam = 0;
    lastTeamToast = Date.now();
  };

  const watchTeam = (next: GameState): void => {
    const hits = next.enemy?.shots.filter((s) => s.result === 'hit') ?? [];
    const fresh = hits.filter((s) => !known.has(cellKey(s)) && s.by !== next.me?.username);
    known = new Set(hits.map(cellKey));
    if (fresh.length === 0) return;
    pendingTeam += fresh.length;
    const wait = Math.max(0, 5000 - (Date.now() - lastTeamToast));
    if (!teamTimer) teamTimer = setTimeout(flushTeam, wait);
  };

  // ---- Cuenta atrás y repintado ----
  function render(): void {
    renderHeader();
    renderBanner();
    redraw();
    renderPanel();
    tabs.hidden = !state.me;
    sea.element.hidden = !state.me;
  }

  const tick = setInterval(() => {
    if (document.visibilityState === 'hidden' || busy) return;
    const { me, battle } = state;
    if (tab === 'enemy' && me && !me.actionReady && battle.status === 'open') {
      renderEnemyPanel();
      if (now() >= me.nextActionAt && !refreshing) {
        refreshing = true;
        void onRefresh().finally(() => {
          refreshing = false;
        });
      }
    }
  }, 1000);

  const onKey = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === 'Enter' && tab === 'enemy' && !actionButton.disabled) actionButton.click();
    else if (event.key.toLowerCase() === 'm') setTab(tab === 'enemy' ? 'mine' : 'enemy');
    else if (event.key === 'Escape') {
      selected = null;
      moveMode = false;
      redraw();
      renderPanel();
    }
  };
  document.addEventListener('keydown', onKey);

  render();
  if (initial.me?.alive && initial.battle.status === 'open') {
    hint('aim', 'Tap a square to aim. You get 1 shot every hour.');
  }
  if (initial.me && !initial.me.alive && seenOnce(`spy-${initial.battle.day}`)) {
    hint('spy', 'Scan an area to reveal enemy ships to your team.');
    modal(
      el('h3', '', '💀 Your ship was sunk'),
      el('p', '', "You're now a 🕵️ SPY. Every hour, scan an area of the enemy sea to reveal their ships to your team.")
    );
  }

  return {
    element: root,
    update: (next) => {
      if (busy) return;
      const wasAlive = state.me?.alive;
      watchTeam(next);
      offset = next.now - Date.now();
      state = next;
      if (wasAlive && next.me && !next.me.alive) {
        modal(
          el('h3', '', '💀 Your ship was sunk'),
          el('p', '', "You're now a 🕵️ SPY. Every hour, scan an area of the enemy sea to reveal their ships to your team.")
        );
        selected = null;
        moveMode = false;
      }
      render();
    },
    dispose: () => {
      clearInterval(tick);
      document.removeEventListener('keydown', onKey);
      if (teamTimer) clearTimeout(teamTimer);
      sea.dispose();
    },
  };
};
