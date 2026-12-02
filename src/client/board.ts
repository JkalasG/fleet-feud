// Tablero 2D del mar. Pantalla jugable ligera y plan B cuando la escena 3D no rinde o no hay WebGL.
import { cellKey, type Cell } from '../shared/sea.ts';
import { el } from './dom.ts';
import { SHIP_COLORS, SIDE_COLORS, type BoardData, type SeaEffect, type SeaView } from './seaView.ts';

const MIN_CELL = 18;
const MAX_CELL = 56;

const COLORS = {
  sea: '#13315c',
  grid: '#1c4272',
  fog: 'rgba(201, 214, 227, 0.35)',
  scan: 'rgba(155, 93, 229, 0.25)',
  hit: '#ffc93c',
  water: '#f1f5f9',
  spy: '#9b5de5',
  dim: 'rgba(0, 0, 0, 0.5)',
  preview: 'rgba(255, 255, 255, 0.28)',
  selected: '#ffffff',
  alert: '#e63946',
};

// La casilla se ajusta al espacio libre (ancho y alto), así el mar siempre se ve entero.
const cellPixels = (size: number, width: number, height: number): number => {
  const fit = Math.floor(Math.min(width, height) / size);
  return Math.min(MAX_CELL, Math.max(MIN_CELL, fit));
};

export const createBoard = (onSelect: (cell: Cell) => void): SeaView => {
  const wrap = el('div', 'board-wrap');
  const canvas = el('canvas');
  wrap.append(canvas);
  const context = canvas.getContext('2d');
  let current: BoardData | null = null;
  let flash: { cells: Cell[]; color: string } | null = null;
  let px = MIN_CELL;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onClick = (event: MouseEvent): void => {
    if (!current) return;
    const cell = { x: Math.floor(event.offsetX / px), y: Math.floor(event.offsetY / px) };
    if (cell.x >= 0 && cell.y >= 0 && cell.x < current.size && cell.y < current.size) {
      onSelect(cell);
    }
  };
  canvas.addEventListener('click', onClick);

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

  const ring = (cell: Cell, color: string): void => {
    if (!context) return;
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(cell.x * px + px / 2, cell.y * px + px / 2, px * 0.42, 0, Math.PI * 2);
    context.stroke();
  };

  const paint = (): void => {
    const data = current;
    if (!data || !context) return;
    px = cellPixels(data.size, wrap.clientWidth - 8, wrap.clientHeight - 8);
    const side = px * data.size;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = side * ratio;
    canvas.height = side * ratio;
    canvas.style.width = `${side}px`;
    canvas.style.height = `${side}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    context.fillStyle = COLORS.sea;
    context.fillRect(0, 0, side, side);

    if (data.fog) {
      const scanned = new Set(data.scanned.map(cellKey));
      const known = new Set([...data.hits, ...data.waters, ...data.scanned].map(cellKey));
      for (let x = 0; x < data.size; x += 1) {
        for (let y = 0; y < data.size; y += 1) {
          const cell = { x, y };
          if (!known.has(cellKey(cell))) fillCell(cell, COLORS.fog, 1);
          else if (scanned.has(cellKey(cell))) fillCell(cell, COLORS.scan, 1);
        }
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
    for (const ally of data.allies) {
      dot(ally, ally.alive ? SIDE_COLORS[data.side] : '#555555', px * 0.22);
    }
    if (data.mine) {
      dot(data.mine, SHIP_COLORS[data.mineColor] ?? '#ffffff', px * 0.3);
      ring(data.mine, data.mineSpotted ? COLORS.alert : '#ffffff');
    }
    for (const cell of data.dim) fillCell(cell, COLORS.dim);
    for (const cell of data.preview) fillCell(cell, COLORS.preview);
    if (flash) for (const cell of flash.cells) fillCell(cell, flash.color);
    if (data.selected) {
      context.strokeStyle = COLORS.selected;
      context.lineWidth = 3;
      context.strokeRect(data.selected.x * px + 2, data.selected.y * px + 2, px - 4, px - 4);
    }
  };

  const observer = new ResizeObserver(() => paint());
  observer.observe(wrap);

  const draw = (data: BoardData): void => {
    current = data;
    paint();
  };

  // Sin 3D la animación es un destello de las casillas afectadas.
  const play = (effect: SeaEffect): Promise<void> => {
    if (effect.kind === 'move') return Promise.resolve();
    const color = effect.kind === 'scan' ? 'rgba(155, 93, 229, 0.6)' : 'rgba(255, 201, 60, 0.6)';
    flash = { cells: effect.cells, color };
    paint();
    return new Promise((resolve) => {
      timer = setTimeout(() => {
        flash = null;
        paint();
        resolve();
      }, 450);
    });
  };

  const dispose = (): void => {
    canvas.removeEventListener('click', onClick);
    observer.disconnect();
    if (timer) clearTimeout(timer);
  };

  return { element: wrap, draw, play, dispose };
};
