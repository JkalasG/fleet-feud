// Tablero 2D del mar. Pantalla jugable ligera y plan B cuando la escena 3D no rinde o no hay WebGL.
import { MAX_HP } from '../shared/rules.ts';
import { cellKey, type Cell } from '../shared/sea.ts';
import { el } from './dom.ts';
import { SHIP_COLORS, SIDE_COLORS, type BoardData, type SeaEffect, type SeaView } from './seaView.ts';

const MIN_CELL = 18;
const MAX_CELL = 56;

const COLORS = {
  sea: '#0e4654',
  seaDeep: '#08202b',
  grid: 'rgba(233, 247, 242, 0.1)',
  fog: 'rgba(233, 247, 242, 0.14)',
  fogAlt: 'rgba(233, 247, 242, 0.07)',
  scan: 'rgba(183, 148, 246, 0.3)',
  flame: '#ffd23f',
  ember: '#ff6b2b',
  water: '#e9f7f2',
  spy: '#b794f6',
  dim: 'rgba(0, 0, 0, 0.5)',
  preview: 'rgba(255, 255, 255, 0.22)',
  selected: '#ffd23f',
  alert: '#ff4d6d',
};

// La casilla se ajusta al espacio libre (ancho y alto), así el mar siempre se ve entero.
const cellPixels = (size: number, width: number, height: number, minCell: number): number => {
  const fit = Math.floor(Math.min(width, height) / size);
  return Math.min(MAX_CELL, Math.max(minCell, fit));
};

type Overlay = (progress: number) => void;

/** `minCell`: lado mínimo de la casilla en píxeles (con dos mares en pantalla caben casillas más pequeñas). */
export const createBoard = (onSelect: (cell: Cell) => void, minCell = MIN_CELL): SeaView => {
  const wrap = el('div', 'board-wrap');
  const canvas = el('canvas');
  wrap.append(canvas);
  const context = canvas.getContext('2d');
  let current: BoardData | null = null;
  let overlay: Overlay | null = null;
  let px = minCell;
  let frame = 0;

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

  const center = (cell: Cell): { x: number; y: number } => ({
    x: cell.x * px + px / 2,
    y: cell.y * px + px / 2,
  });

  const circle = (x: number, y: number, radius: number, color: string): void => {
    if (!context) return;
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  };

  /** Barco de lado: casco, mástil y vela. `sunk` lo inclina y lo oscurece. */
  const boat = (cell: Cell, color: string, scale: number, sunk = false): void => {
    if (!context) return;
    const { x, y } = center(cell);
    const u = px * 0.5 * scale;
    context.save();
    context.translate(x, y + u * 0.15);
    if (sunk) context.rotate(0.35);
    context.fillStyle = 'rgba(0, 0, 0, 0.3)';
    context.beginPath();
    context.ellipse(0, u * 0.62, u * 0.95, u * 0.2, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = sunk ? '#2b2f33' : color;
    context.beginPath();
    context.moveTo(-u * 0.95, u * 0.05);
    context.lineTo(u * 0.95, u * 0.05);
    context.quadraticCurveTo(u * 0.7, u * 0.62, u * 0.35, u * 0.62);
    context.lineTo(-u * 0.4, u * 0.62);
    context.quadraticCurveTo(-u * 0.75, u * 0.62, -u * 0.95, u * 0.05);
    context.fill();
    context.fillStyle = sunk ? '#454b50' : 'rgba(255, 255, 255, 0.85)';
    context.fillRect(-u * 0.95, u * 0.05, u * 1.9, u * 0.1);
    context.fillStyle = sunk ? '#3a3f44' : '#5a3d2b';
    context.fillRect(-u * 0.04, -u * 0.95, u * 0.08, u * 1.0);
    context.fillStyle = sunk ? '#555c62' : '#fff6e0';
    context.beginPath();
    context.moveTo(u * 0.1, -u * 0.9);
    context.quadraticCurveTo(u * 0.75, -u * 0.4, u * 0.1, -u * 0.05);
    context.fill();
    context.restore();
  };

  const ripple = (cell: Cell, progress = 1): void => {
    if (!context) return;
    const { x, y } = center(cell);
    context.lineWidth = Math.max(1.5, px * 0.05);
    for (let i = 0; i < 2; i += 1) {
      const radius = px * (0.12 + 0.17 * (i + 1)) * (0.5 + progress * 0.5);
      context.strokeStyle = `rgba(233, 247, 242, ${(0.75 - i * 0.3) * (1.1 - progress * 0.3)})`;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.stroke();
    }
    circle(x, y, px * 0.06, COLORS.water);
  };

  /** Estrella de explosión: puntas amarillas y naranjas con núcleo claro. */
  const blast = (cell: Cell, size: number): void => {
    if (!context) return;
    const ctx = context;
    const { x, y } = center(cell);
    const star = (outer: number, inner: number, color: string, turn: number): void => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 16; i += 1) {
        const radius = i % 2 === 0 ? outer : inner;
        const angle = (i / 16) * Math.PI * 2 + turn;
        const px2 = x + Math.cos(angle) * radius;
        const py2 = y + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px2, py2);
        else ctx.lineTo(px2, py2);
      }
      ctx.closePath();
      ctx.fill();
    };
    circle(x, y, px * 0.7 * size, 'rgba(255, 107, 43, 0.25)');
    star(px * 0.62 * size, px * 0.3 * size, COLORS.ember, 0);
    star(px * 0.46 * size, px * 0.22 * size, COLORS.flame, 0.2);
    circle(x, y, px * 0.14 * size, '#fff6e0');
  };

  /** Barra de vida sobre un barco: verde, amarilla o roja según lo que le queda. */
  const hpBar = (cell: Cell, hp: number): void => {
    if (!context) return;
    const width = px * 0.8;
    const height = Math.max(3, px * 0.13);
    const x = cell.x * px + (px - width) / 2;
    const y = cell.y * px + 1;
    const fraction = Math.max(0, Math.min(1, hp / MAX_HP));
    context.fillStyle = 'rgba(6, 23, 31, 0.9)';
    context.fillRect(x - 1, y - 1, width + 2, height + 2);
    context.fillStyle = fraction > 0.6 ? '#3ddc97' : fraction > 0.3 ? '#ffd23f' : '#ff4d4d';
    context.fillRect(x, y, width * fraction, height);
  };

  const drawFlame = (cell: Cell): void => {
    boat(cell, '#000000', 0.8, true);
    blast(cell, 0.75);
  };

  const paint = (): void => {
    const data = current;
    if (!data || !context) return;
    px = cellPixels(data.size, wrap.clientWidth - 8, wrap.clientHeight - 8, minCell);
    const side = px * data.size;
    const ratio = window.devicePixelRatio || 1;
    const wanted = Math.round(side * ratio);
    if (canvas.width !== wanted) {
      canvas.width = wanted;
      canvas.height = wanted;
      canvas.style.width = `${side}px`;
      canvas.style.height = `${side}px`;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const gradient = context.createLinearGradient(0, 0, 0, side);
    gradient.addColorStop(0, COLORS.sea);
    gradient.addColorStop(1, COLORS.seaDeep);
    context.fillStyle = gradient;
    context.fillRect(0, 0, side, side);

    if (data.fog) {
      const scanned = new Set(data.scanned.map(cellKey));
      const known = new Set([...data.hits, ...data.damaged, ...data.waters, ...data.scanned].map(cellKey));
      for (let x = 0; x < data.size; x += 1) {
        for (let y = 0; y < data.size; y += 1) {
          const cell = { x, y };
          if (!known.has(cellKey(cell))) fillCell(cell, (x + y) % 2 === 0 ? COLORS.fog : COLORS.fogAlt, 1);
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

    // Letras y números en los bordes para poder decir "B7".
    context.fillStyle = 'rgba(233, 247, 242, 0.35)';
    context.font = `700 ${Math.max(8, px * 0.26)}px system-ui, sans-serif`;
    context.textAlign = 'left';
    context.textBaseline = 'top';
    for (let i = 0; i < data.size; i += 1) {
      context.fillText(String.fromCharCode(65 + i), i * px + 3, 2);
      if (i > 0) context.fillText(String(i + 1), 3, i * px + 2);
    }

    for (const cell of data.waters) ripple(cell);
    for (const cell of data.hits) drawFlame(cell);
    const spotMark = (cell: Cell): void => {
      const { x, y } = center(cell);
      context.strokeStyle = COLORS.spy;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, px * 0.45, 0, Math.PI * 2);
      context.stroke();
      boat(cell, COLORS.spy, 0.8);
    };
    for (const cell of data.spotted) spotMark(cell);
    // Los barcos enemigos tocados se ven como los avistados, con su barra de vida.
    for (const ship of data.damaged) spotMark(ship);
    const bars: { cell: Cell; hp: number }[] = data.damaged.map((ship) => ({ cell: ship, hp: ship.hp }));
    for (const ally of data.allies) {
      boat(ally, SIDE_COLORS[data.side], 0.85, !ally.alive);
      if (ally.alive && ally.hp < MAX_HP) bars.push({ cell: ally, hp: ally.hp });
    }
    for (const cell of data.dim) fillCell(cell, COLORS.dim);
    for (const cell of data.preview) fillCell(cell, COLORS.preview);
    if (data.mine) {
      const { x, y } = center(data.mine);
      const alert = data.mineSpotted;
      circle(x, y, px * 0.55, alert ? 'rgba(255, 77, 109, 0.35)' : 'rgba(255, 255, 255, 0.22)');
      context.strokeStyle = alert ? COLORS.alert : '#ffffff';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(x, y, px * 0.5, 0, Math.PI * 2);
      context.stroke();
      boat(data.mine, SHIP_COLORS[data.mineColor] ?? '#ffffff', 1.2);
      if (data.mineHp > 0 && data.mineHp < MAX_HP) bars.push({ cell: data.mine, hp: data.mineHp });
    }
    if (data.selected) {
      context.strokeStyle = COLORS.selected;
      context.lineWidth = 3;
      context.strokeRect(data.selected.x * px + 2, data.selected.y * px + 2, px - 4, px - 4);
      context.fillStyle = 'rgba(255, 210, 63, 0.15)';
      context.fillRect(data.selected.x * px + 2, data.selected.y * px + 2, px - 4, px - 4);
    }
    for (const bar of bars) hpBar(bar.cell, bar.hp);
    overlay?.(0);
  };

  const draw = (data: BoardData): void => {
    current = data;
    paint();
  };

  const observer = new ResizeObserver(() => paint());
  observer.observe(wrap);

  /** Anima con requestAnimationFrame solo mientras dura el efecto. */
  const animate = (duration: number, step: (t: number) => void): Promise<void> =>
    new Promise((resolve) => {
      const begin = performance.now();
      const tick = (now: number): void => {
        const t = Math.min(1, (now - begin) / duration);
        overlay = () => step(t);
        paint();
        if (t < 1) {
          frame = requestAnimationFrame(tick);
        } else {
          overlay = null;
          paint();
          resolve();
        }
      };
      frame = requestAnimationFrame(tick);
    });

  const play = async (effect: SeaEffect): Promise<void> => {
    if (!current || !context) return;
    const ctx = context;
    if (effect.kind === 'shot') {
      const side = px * current.size;
      for (const cell of effect.cells) {
        const target = center(cell);
        const start = { x: current.gunner === null ? side / 2 : (current.gunner + 0.5) * px, y: side + px };
        // Proyectil en arco desde el borde inferior.
        await animate(650, (t) => {
          const x = start.x + (target.x - start.x) * t;
          const y = start.y + (target.y - start.y) * t - Math.sin(t * Math.PI) * px * 2.2;
          circle(x, y, px * 0.3, 'rgba(255, 210, 63, 0.35)');
          circle(x, y, px * (0.17 - t * 0.04), COLORS.flame);
          circle(x, y, px * 0.07, '#fff6e0');
        });
        // Impacto: explosión con chispas, o anillos de agua.
        const hit = cell.result === 'hit';
        await animate(hit ? 650 : 500, (t) => {
          if (hit) {
            blast(cell, 0.4 + t * 1.2);
            for (let i = 0; i < 8; i += 1) {
              const angle = (i / 8) * Math.PI * 2;
              circle(
                target.x + Math.cos(angle) * px * t * 0.95,
                target.y + Math.sin(angle) * px * t * 0.95 - t * px * 0.3,
                px * 0.06 * (1 - t),
                COLORS.flame
              );
            }
          } else {
            ripple(cell, t);
          }
        });
      }
      return;
    }
    if (effect.kind === 'incoming') {
      // Todas a la vez, cayendo desde arriba: primero el vuelo y después los impactos.
      await animate(800, (t) => {
        effect.cells.forEach((cell, index) => {
          const target = center(cell);
          const startX = ((index + 1) / (effect.cells.length + 1)) * px * (current?.size ?? 0);
          const x = startX + (target.x - startX) * t;
          const y = -px + (target.y + px) * t - Math.sin(t * Math.PI) * px * 1.5;
          circle(x, y, px * 0.4, 'rgba(255, 77, 109, 0.4)');
          circle(x, y, px * 0.2, COLORS.alert);
        });
      });
      await animate(700, (t) => {
        for (const cell of effect.cells) {
          if (cell.result === 'hit') blast(cell, 0.4 + t * (cell.onYou ? 2 : 1.2));
          else ripple(cell, t);
        }
      });
      return;
    }
    if (effect.kind === 'scan') {
      await animate(900, (t) => {
        for (const cell of effect.cells) {
          const { x, y } = center(cell);
          ctx.strokeStyle = `rgba(183, 148, 246, ${0.9 - t * 0.7})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, px * (0.2 + t * 0.9), 0, Math.PI * 2);
          ctx.stroke();
        }
      });
      return;
    }
    // Movimiento: una estela une la casilla de origen con la de destino.
    await animate(600, (t) => {
      const from = center(effect.from);
      const to = center(effect.to);
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * (1 - t)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      circle(x, y, px * 0.35, 'rgba(255, 255, 255, 0.3)');
    });
  };

  const dispose = (): void => {
    canvas.removeEventListener('click', onClick);
    observer.disconnect();
    cancelAnimationFrame(frame);
  };

  return { element: wrap, draw, play, setTheme: () => undefined, dispose };
};
