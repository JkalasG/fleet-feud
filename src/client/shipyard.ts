// Pantalla 2: crear o editar el barco (nombre y piezas). Las piezas bloqueadas se desbloquean con rango.
import { rankForXp } from '../shared/progression.ts';
import { checkShipName, MAX_SHIP_NAME, PIECES, type Piece, type ShipLook } from '../shared/ship.ts';
import { el, toast } from './dom.ts';
import { SHIP_COLORS } from './seaView.ts';

type ShipyardOptions = {
  name: string;
  look: ShipLook;
  /** XP del jugador: decide qué piezas están desbloqueadas. */
  xp: number;
  /** Devuelve true si se guardó bien. */
  onSave: (name: string, look: ShipLook) => Promise<boolean>;
  onSkip: () => void;
};

const drawShip = (canvas: HTMLCanvasElement, color: string, sail: string, flag: string): void => {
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
  if (sail === 'striped') {
    context.strokeStyle = '#e63946';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(width * 0.53, height * 0.32);
    context.lineTo(width * 0.66, height * 0.32);
    context.moveTo(width * 0.53, height * 0.42);
    context.lineTo(width * 0.73, height * 0.42);
    context.stroke();
  }
  if (flag === 'skull') {
    context.fillStyle = '#111111';
    context.fillRect(width * 0.51, height * 0.06, width * 0.1, height * 0.07);
  }
};

export const renderShipyard = ({ name, look, xp, onSave, onSkip }: ShipyardOptions): HTMLElement => {
  const rank = rankForXp(xp);
  const chosen: ShipLook = { ...look };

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

  const redraw = (): void =>
    drawShip(preview, SHIP_COLORS[chosen.color] ?? '#ffffff', chosen.sail, chosen.flag);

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

  // Una fila por tipo de pieza; las bloqueadas llevan candado y avisan de qué rango las abre.
  const row = (slot: keyof ShipLook, title: string): HTMLElement => {
    const holder = el('div', 'piece-row', el('span', 'piece-title', title));
    const buttons = new Map<string, HTMLButtonElement>();
    const refresh = (): void => {
      for (const [id, button] of buttons) button.classList.toggle('on', id === chosen[slot]);
    };
    for (const piece of PIECES[slot]) {
      const unlocked = piece.level <= rank.level;
      const button = pieceButton(slot, piece, unlocked);
      button.addEventListener('click', () => {
        if (!unlocked) {
          toast(`Unlocks at Rank ${piece.level}`);
          return;
        }
        chosen[slot] = piece.id;
        refresh();
        redraw();
      });
      buttons.set(piece.id, button);
      holder.append(button);
    }
    refresh();
    return holder;
  };

  launch.addEventListener('click', async () => {
    if (!validate()) return;
    launch.disabled = true;
    const saved = await onSave(input.value, chosen);
    if (!saved) launch.disabled = false;
  });

  const skip = el('button', 'secondary', 'Skip →');
  skip.addEventListener('click', onSkip);

  validate();
  redraw();

  return el(
    'section',
    'poll shipyard',
    el('div', 'header', el('span', '', 'Build your ship'), skip),
    preview,
    el('div', 'name-row', el('label', '', 'Name'), input, counter),
    problem,
    row('color', 'Color'),
    row('hull', 'Hull'),
    row('sail', 'Sail'),
    row('flag', 'Flag'),
    launch
  );
};

const pieceButton = (slot: keyof ShipLook, piece: Piece, unlocked: boolean): HTMLButtonElement => {
  if (slot === 'color') {
    const swatch = el('button', `swatch${unlocked ? '' : ' locked-swatch'}`, unlocked ? '' : '🔒');
    swatch.style.background = SHIP_COLORS[piece.id] ?? '#ffffff';
    swatch.setAttribute('aria-label', unlocked ? piece.label : `${piece.label} (locked)`);
    return swatch;
  }
  return el('button', `piece${unlocked ? '' : ' locked'}`, unlocked ? piece.label : `🔒 ${piece.label}`);
};
