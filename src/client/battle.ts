// Pantalla 3: batalla en el mar enemigo (disparar, o espiar si te han hundido).
import type { GameState, MeView } from '../shared/protocol.ts';
import { areaCells, cellLabel, type Cell } from '../shared/sea.ts';
import { createBoard } from './board.ts';
import { el, formatTimeLeft } from './dom.ts';

type BattleOptions = {
  state: GameState;
  onShoot: (cell: Cell) => Promise<void>;
  onSpy: (cell: Cell) => Promise<void>;
};

const verdict = (state: GameState): string => {
  const { battle } = state;
  if (battle.winner === 'draw') return '🤝 Draw';
  if (battle.winner === 'A') return `🏆 ${battle.optionA} won`;
  if (battle.winner === 'B') return `🏆 ${battle.optionB} won`;
  return 'Battle closed';
};

const score = (side: 'a' | 'b', symbol: string, name: string, percent: number, count: number) =>
  el('div', `score ${side}`, `${symbol} ${name} ${percent}%`, el('small', '', `${count} ships`));

export const renderBattle = ({ state, onShoot, onSpy }: BattleOptions): HTMLElement => {
  const { battle, me, enemy, now } = state;
  const open = battle.status === 'open';
  const enemySize = me?.side === 'B' ? battle.sizeA : battle.sizeB;
  let selected: Cell | null = null;

  const board = createBoard((cell) => {
    selected = cell;
    refresh();
  });

  const action = el('button', 'fire');
  const status = el('p', 'status');

  const cooldown = (info: MeView): string =>
    info.actionReady ? '' : `Next ${info.alive ? 'shot' : 'scan'} in ${formatTimeLeft(info.nextActionAt - Date.now())}`;

  const refresh = (): void => {
    const shape = me ? (me.alive ? me.shotShape : me.spyShape) : 'single';
    board.draw({
      size: enemySize,
      hits: enemy?.shots.filter((s) => s.result === 'hit') ?? [],
      waters: enemy?.shots.filter((s) => s.result === 'water') ?? [],
      spotted: enemy?.spotted ?? [],
      scanned: enemy?.scanned ?? [],
      mine: null,
      selected,
      preview: selected ? areaCells(selected, shape, enemySize) : [],
    });
    if (!me || !open) {
      action.hidden = true;
      status.textContent = open ? '' : verdict(state);
      return;
    }
    const spying = !me.alive;
    action.className = `fire ${spying ? 'spy' : me.side === 'A' ? 'a' : 'b'}`;
    action.disabled = !me.actionReady || !selected;
    const target = selected ? cellLabel(selected) : '…';
    action.textContent = spying ? `🕵️ Reveal ${target}` : `💥 Fire at ${target}`;
    status.textContent =
      cooldown(me) || (selected ? '' : spying ? 'Tap a square to scan' : 'Tap a square to aim');
  };

  action.addEventListener('click', async () => {
    if (!selected || !me) return;
    action.disabled = true;
    const cell = selected;
    selected = null;
    await (me.alive ? onShoot(cell) : onSpy(cell));
  });

  refresh();
  const timer = setInterval(() => {
    if (!action.isConnected) clearInterval(timer);
    else if (me && !me.actionReady) refresh();
  }, 30000);

  const alert = me?.spottedAt && me.alive ? el('div', 'alert', "⚠️ You've been spotted!") : '';
  const spyBanner = me && !me.alive ? el('div', 'pill', '🕵️ SPY MODE — you were sunk') : '';

  return el(
    'section',
    'battle',
    el(
      'div',
      'header',
      el('span', '', me ? `⚓ ${me.shipName}` : '⚓ FLEET FEUD'),
      el('span', 'meta', open ? `${formatTimeLeft(battle.endsAt - now)} left` : 'closed')
    ),
    el(
      'div',
      'scoreboard',
      score('a', '▲', battle.optionA, battle.percentA, battle.countA),
      score('b', '●', battle.optionB, battle.percentB, battle.countB)
    ),
    alert,
    spyBanner,
    board.element,
    el('div', 'actions', status, action)
  );
};
