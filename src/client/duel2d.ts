// Los dos mares en 2D, juntos en un solo marco y separados por una línea (plan B cuando no hay 3D).
import { createBoard } from './board.ts';
import { el } from './dom.ts';
import { splitFor } from './layout.ts';
import { tagColor, type BoardKey, type Duel, type DuelView, type SeaEffect } from './seaView.ts';
import type { Cell } from '../shared/sea.ts';

// Con los dos mares en pantalla cada casilla es más pequeña que con uno solo.
const MIN_CELL = 8;

export const createDuel2d = (onSelect: (board: BoardKey, cell: Cell) => void): DuelView => {
  const enemy = createBoard((cell) => onSelect('enemy', cell), MIN_CELL);
  const mine = createBoard((cell) => onSelect('mine', cell), MIN_CELL);
  const enemyTag = el('div', 'board-tag enemy');
  const mineTag = el('div', 'board-tag mine');

  const frame = el(
    'div',
    'duel2d',
    el('div', 'duel2d-side', enemyTag, enemy.element),
    el('div', 'duel2d-divider'),
    el('div', 'duel2d-side', mineTag, mine.element)
  );

  // Igual que en 3D: de lado en pantallas anchas, uno sobre otro en las altas.
  const arrange = (): void => {
    if (frame.clientWidth === 0 || frame.clientHeight === 0) return;
    frame.dataset['split'] = splitFor(frame.clientWidth / frame.clientHeight);
  };
  const observer = new ResizeObserver(arrange);
  observer.observe(frame);

  return {
    element: frame,
    draw: (duel: Duel) => {
      enemyTag.textContent = duel.enemy.title;
      mineTag.textContent = duel.mine.title;
      enemyTag.style.setProperty('--tag', tagColor('enemy', duel.enemy.side));
      mineTag.style.setProperty('--tag', tagColor('mine', duel.mine.side));
      enemy.draw(duel.enemy);
      mine.draw(duel.mine);
    },
    // Los disparos y escaneos van al mar enemigo; el movimiento, al propio.
    play: (effect: SeaEffect) => (effect.kind === 'move' ? mine.play(effect) : enemy.play(effect)),
    setTheme: () => undefined,
    dispose: () => {
      observer.disconnect();
      enemy.dispose();
      mine.dispose();
    },
  };
};
