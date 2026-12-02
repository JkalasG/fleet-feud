// Pantalla 6: ranking del día con tres pestañas y tu posición siempre visible.
import { getLeaderboard } from './api.ts';
import { el, toast } from './dom.ts';
import { tr } from './i18n.ts';
import type { GameState, LeaderTab, Leaderboard } from '../shared/protocol.ts';

type TabName = 'gunners' | 'spies' | 'survivors';

const TABS = (): { name: TabName; label: string; unit: string }[] => [
  { name: 'gunners', label: tr('💥 Gunners', '💥 Artilleros'), unit: 'sunk' },
  { name: 'spies', label: tr('🕵️ Spies', '🕵️ Espías'), unit: 'sunk' },
  { name: 'survivors', label: tr('🟢 Survivors', '🟢 Supervivientes'), unit: '' },
];

const row = (entry: LeaderTab['rows'][number], unit: string, first: boolean): HTMLElement =>
  el(
    'li',
    'leader-row',
    el('span', 'rank', `#${entry.rank}`),
    el(
      'span',
      'who',
      el('strong', '', `${entry.side === 'A' ? '▲' : '●'} u/${entry.username}`),
      el('small', '', entry.shipName),
      first && unit === 'sunk' ? el('small', 'admiral', tr('⚓ Admiral of the day', '⚓ Almirante del día')) : ''
    ),
    el('span', 'score', unit ? `${entry.score}` : '🟢')
  );

export const showLeaderboard = (state: GameState): void => {
  const list = el('ol', 'leader-list');
  const mine = el('p', 'leader-me');
  let board: Leaderboard | null = null;
  let current: TabName = 'gunners';
  const buttons = new Map<TabName, HTMLButtonElement>();

  const render = (): void => {
    if (!board) return;
    const tab = board[current];
    const unit = TABS().find((candidate) => candidate.name === current)?.unit ?? '';
    list.replaceChildren(
      ...(tab.rows.length > 0
        ? tab.rows.map((entry, index) => row(entry, unit, index === 0))
        : [el('li', 'hint', tr('Nobody here yet', 'Aún no hay nadie'))])
    );
    mine.textContent = tab.me
      ? `${tr('You', 'Tú')}: #${tab.me.rank}${unit ? ` · ${tab.me.score} ${tr(tab.me.score === 1 ? 'ship' : 'ships', tab.me.score === 1 ? 'barco' : 'barcos')}` : ''}`
      : state.me
        ? tr('You: not ranked yet', 'Tú: sin clasificar aún')
        : '';
    for (const [name, button] of buttons) button.classList.toggle('on', name === current);
  };

  const tabs = el('div', 'tabs');
  for (const tab of TABS()) {
    const button = el('button', 'tab', tab.label);
    button.addEventListener('click', () => {
      current = tab.name;
      render();
    });
    buttons.set(tab.name, button);
    tabs.append(button);
  }

  const close = el('button', 'secondary', tr('Close', 'Cerrar'));
  const card = el('div', 'modal-card leaderboard', el('h3', '', `${tr('Leaderboard', 'Clasificación')} · ${state.battle.day}`), tabs, list, mine, close);
  const overlay = el('div', 'modal', card);
  close.addEventListener('click', () => overlay.remove());
  document.body.append(overlay);

  getLeaderboard()
    .then((response) => {
      board = response.board;
      render();
    })
    .catch(() => {
      toast(tr('Could not load the leaderboard', 'No se pudo cargar la clasificación'));
      overlay.remove();
    });
};
