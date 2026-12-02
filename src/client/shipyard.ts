// Pantalla 2: crear o editar el barco (nombre y piezas). Las piezas bloqueadas se desbloquean con rango.
import { BASIC_PIECES, checkShipName, MAX_SHIP_NAME, type ShipLook } from '../shared/ship.ts';
import { el, toast } from './dom.ts';
import { SHIP_COLORS } from './seaView.ts';

type ShipyardOptions = {
  name: string;
  look: ShipLook;
  /** Devuelve true si se guardó bien. */
  onSave: (name: string, look: ShipLook) => Promise<boolean>;
  onSkip: () => void;
};

/** Piezas que existen pero aún no se pueden usar (se muestran con candado). */
const LOCKED = {
  hull: [{ label: 'Frigate', level: 4 }],
  sail: [{ label: 'Striped', level: 2 }],
  flag: [{ label: 'Skull', level: 5 }],
} as const;

const drawShip = (canvas: HTMLCanvasElement, color: string): void => {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#13315c';
  context.fillRect(0, height * 0.72, width, height * 0.28);
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(width * 0.18, height * 0.55);
  context.lineTo(width * 0.82, height * 0.55);
  context.lineTo(width * 0.7, height * 0.78);
  context.lineTo(width * 0.3, height * 0.78);
  context.closePath();
  context.fill();
  context.fillStyle = '#8da9c4';
  context.fillRect(width * 0.49, height * 0.12, width * 0.02, height * 0.43);
  context.fillStyle = '#f1f5f9';
  context.beginPath();
  context.moveTo(width * 0.53, height * 0.15);
  context.lineTo(width * 0.78, height * 0.5);
  context.lineTo(width * 0.53, height * 0.5);
  context.closePath();
  context.fill();
};

export const renderShipyard = ({ name, look, onSave, onSkip }: ShipyardOptions): HTMLElement => {
  let color = look.color;

  const input = el('input', 'name-input');
  input.value = name;
  input.maxLength = MAX_SHIP_NAME;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Ship name');
  const counter = el('span', 'counter');
  const problem = el('p', 'problem');
  const launch = el('button', 'fire a', '⚓ LAUNCH MY SHIP');
  const preview = el('canvas', 'ship-preview');
  preview.width = 220;
  preview.height = 130;

  const validate = (): boolean => {
    counter.textContent = `${input.value.length}/${MAX_SHIP_NAME}`;
    const checked = checkShipName(input.value);
    problem.textContent = checked.ok
      ? ''
      : checked.reason === 'not_allowed'
        ? "That name isn't allowed"
        : checked.reason === 'empty'
          ? 'Give your ship a name'
          : `Max ${MAX_SHIP_NAME} characters`;
    launch.disabled = !checked.ok;
    return checked.ok;
  };
  input.addEventListener('input', validate);

  const swatches = BASIC_PIECES.color.map((option) => {
    const swatch = el('button', 'swatch');
    swatch.style.background = SHIP_COLORS[option] ?? '#ffffff';
    swatch.setAttribute('aria-label', option);
    swatch.addEventListener('click', () => {
      color = option;
      for (const other of swatches) other.classList.toggle('on', other === swatch);
      drawShip(preview, SHIP_COLORS[option] ?? '#ffffff');
    });
    swatch.classList.toggle('on', option === color);
    return swatch;
  });

  const lockedRow = (title: string, pieces: readonly { label: string; level: number }[]): HTMLElement => {
    const row = el('div', 'piece-row', el('span', 'piece-title', title));
    for (const piece of pieces) {
      const lock = el('button', 'piece locked', `🔒 ${piece.label}`);
      lock.addEventListener('click', () => toast(`Unlocks at Rank ${piece.level}`));
      row.append(lock);
    }
    return row;
  };

  launch.addEventListener('click', async () => {
    if (!validate()) return;
    launch.disabled = true;
    const saved = await onSave(input.value, { ...look, color });
    if (!saved) launch.disabled = false;
  });

  const skip = el('button', 'secondary', 'Skip →');
  skip.addEventListener('click', onSkip);

  validate();
  drawShip(preview, SHIP_COLORS[color] ?? '#ffffff');

  return el(
    'section',
    'poll shipyard',
    el('div', 'header', el('span', '', 'Build your ship'), skip),
    preview,
    el('div', 'name-row', el('label', '', 'Name'), input, counter),
    problem,
    el('div', 'piece-row', el('span', 'piece-title', 'Color'), ...swatches),
    lockedRow('Hull', LOCKED.hull),
    lockedRow('Sail', LOCKED.sail),
    lockedRow('Flag', LOCKED.flag),
    launch
  );
};
