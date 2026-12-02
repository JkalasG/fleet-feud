// Tablero 2D del mar. Sirve de pantalla jugable y de plan B si la escena 3D no rinde en el móvil.
import { cellKey, type Cell } from '../shared/sea.ts';
import { el } from './dom.ts';

export type BoardData = {
  size: number;
  hits: Cell[];
  waters: Cell[];
  /** Barcos enemigos descubiertos por espionaje. */
  spotted: Cell[];
  /** Casillas ya revisadas por espías. */
  scanned: Cell[];
  /** Tu propio barco (solo se dibuja en "Mi mar"). */
  mine: Cell | null;
  selected: Cell | null;
  /** Casillas que cubriría el disparo si lo confirmas. */
  preview: Cell[];
};

export type Board = {
  element: HTMLElement;
  draw: (data: BoardData) => void;
};

const MIN_CELL = 28;
const MAX_CELL = 44;

const COLORS = {
  sea: '#13315c',
  grid: '#1c4272',
  fog: 'rgba(201, 214, 227, 0.35)',
  hit: '#ffc93c',
  water: '#f1f5f9',
  spy: '#9b5de5',
  mine: '#ffffff',
  preview: 'rgba(255, 255, 255, 0.28)',
  selected: '#ffffff',
};

const cellPixels = (size: number): number => {
  const fit = Math.floor((window.innerWidth - 28) / size);
  return Math.min(MAX_CELL, Math.max(MIN_CELL, fit));
};

export const createBoard = (onSelect: (cell: Cell) => void): Board => {
  const wrap = el('div', 'board-wrap');
  const canvas = el('canvas');
  wrap.append(canvas);
  const context = canvas.getContext('2d');
  let current: BoardData | null = null;
  let px = MIN_CELL;

  canvas.addEventListener('click', (event) => {
    if (!current) return;
    const cell = { x: Math.floor(event.offsetX / px), y: Math.floor(event.offsetY / px) };
    if (cell.x >= 0 && cell.y >= 0 && cell.x < current.size && cell.y < current.size) {
      onSelect(cell);
    }
  });

  const fillCell = (cell: Cell, color: string, inset = 0): void => {
    if (!context) return;
    context.fillStyle = color;
    context.fillRect(cell.x * px + inset, cell.y * px + inset, px - inset * 2, px - inset * 2);
  };

  const dot = (cell: Cell, color: string, radius: number): void => {
    if (!context) return;
    context.fillStyle = color;
    context.beginPath();
    context.arc(cell.x * px + px / 2, cell.y * px + px / 2, radius, 0, Math.PI * 2);
    context.fill();
  };

  const draw = (data: BoardData): void => {
    current = data;
    if (!context) return;
    px = cellPixels(data.size);
    const side = px * data.size;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = side * ratio;
    canvas.height = side * ratio;
    canvas.style.width = `${side}px`;
    canvas.style.height = `${side}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    context.fillStyle = COLORS.sea;
    context.fillRect(0, 0, side, side);

    const scanned = new Set(data.scanned.map(cellKey));
    const known = new Set([...data.hits, ...data.waters, ...data.scanned].map(cellKey));
    for (let x = 0; x < data.size; x += 1) {
      for (let y = 0; y < data.size; y += 1) {
        const cell = { x, y };
        if (!known.has(cellKey(cell))) fillCell(cell, COLORS.fog, 1);
        else if (scanned.has(cellKey(cell))) fillCell(cell, 'rgba(155, 93, 229, 0.25)', 1);
      }
    }

    context.strokeStyle = COLORS.grid;
    context.lineWidth = 1;
    context.beginPath();
    for (let i = 0; i <= data.size; i += 1) {
      context.moveTo(i * px + 0.5, 0);
      context.lineTo(i * px + 0.5, side);
      context.moveTo(0, i * px + 0.5);
      context.lineTo(side, i * px + 0.5);
    }
    context.stroke();

    for (const cell of data.waters) dot(cell, COLORS.water, px * 0.12);
    for (const cell of data.hits) {
      fillCell(cell, COLORS.hit, 3);
      dot(cell, '#0b2545', px * 0.14);
    }
    for (const cell of data.spotted) {
      fillCell(cell, COLORS.spy, 3);
      dot(cell, '#ffffff', px * 0.14);
    }
    if (data.mine) {
      dot(data.mine, COLORS.mine, px * 0.3);
    }
    for (const cell of data.preview) fillCell(cell, COLORS.preview);
    if (data.selected) {
      context.strokeStyle = COLORS.selected;
      context.lineWidth = 3;
      context.strokeRect(data.selected.x * px + 2, data.selected.y * px + 2, px - 4, px - 4);
    }
  };

  return { element: wrap, draw };
};
