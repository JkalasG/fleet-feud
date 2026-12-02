// Vista previa en el feed. Tiene que ser ligera: solo texto, sin escena 3D.
import { requestExpandedMode } from '@devvit/web/client';
import { getState } from './api.ts';
import { el } from './dom.ts';
import type { GameState } from '../shared/protocol.ts';

const root = document.getElementById('root');

const share = (a: number, b: number): number => (a + b === 0 ? 50 : (a / (a + b)) * 100);

const render = (state: GameState): void => {
  if (!root) return;
  const { battle, me } = state;
  const closed = battle.status === 'closed';
  const bar = el('div', 'bar', el('div', 'a'), el('div', 'b'));
  const [barA, barB] = bar.children;
  if (barA instanceof HTMLElement) barA.style.width = `${share(battle.countA, battle.countB)}%`;
  if (barB instanceof HTMLElement) barB.style.width = `${100 - share(battle.countA, battle.countB)}%`;

  const label = closed ? 'See the result' : me ? '⚓ BACK TO BATTLE' : '⚓ PICK A SIDE';
  const button = el('button', '', label);
  button.addEventListener('click', (event) => requestExpandedMode(event, 'game'));

  root.replaceChildren(
    el('h1', 'brand', '⚓ FLEET FEUD'),
    el('p', 'question', battle.question),
    el(
      'div',
      'versus',
      el('span', 'a', `▲ ${battle.optionA} ${battle.countA}`),
      el('span', 'b', `${battle.optionB} ${battle.countB} ●`)
    ),
    bar,
    el(
      'p',
      'sunk',
      closed
        ? `Final: ${battle.optionA} ${battle.percentA}% · ${battle.optionB} ${battle.percentB}% sunk`
        : `💥 ${battle.optionA} ${battle.percentA}% sunk · ${battle.optionB} ${battle.percentB}% sunk`
    ),
    button
  );
};

const start = async (): Promise<void> => {
  try {
    const { state } = await getState();
    if (state) render(state);
  } catch {
    // Si falla la carga se queda la portada básica.
    const button = el('button', '', '⚓ PLAY');
    button.addEventListener('click', (event) => requestExpandedMode(event, 'game'));
    root?.append(button);
  }
};

void start();
