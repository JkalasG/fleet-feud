// Pantalla 2: crear o editar el barco (nombre y piezas). Las piezas bloqueadas se desbloquean con rango.
import { RANKS, rankForXp } from '../shared/progression.ts';
import { checkShipName, MAX_SHIP_NAME, PIECES, type Piece, type ShipLook } from '../shared/ship.ts';
import { el, toast } from './dom.ts';
import { langButton, pieceName, tr } from './i18n.ts';
import { icon, labeled } from './icons.ts';
import { SHIP_COLORS } from './seaView.ts';
import { createShipPreview } from './shipPreview.ts';

type ShipyardOptions = {
  name: string;
  look: ShipLook;
  /** XP del jugador: decide qué piezas están desbloqueadas. */
  xp: number;
  /** Devuelve true si se guardó bien. */
  onSave: (name: string, look: ShipLook) => Promise<boolean>;
  onSkip: () => void;
};

export const renderShipyard = ({ name, look, xp, onSave, onSkip }: ShipyardOptions): HTMLElement => {
  const rank = rankForXp(xp);
  const chosen: ShipLook = { ...look };

  const input = el('input', 'name-input');
  input.value = name;
  input.maxLength = MAX_SHIP_NAME;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', tr('Ship name', 'Nombre del barco'));
  const counter = el('span', 'counter');
  const problem = el('p', 'problem');
  const launch = el('button', 'fire a', labeled('anchor', tr('LAUNCH MY SHIP', 'BOTAR MI BARCO')));
  // El mismo barco 3D de la partida, girando sobre un mar al atardecer; con su nombre en un rótulo.
  const preview = createShipPreview(chosen, name);

  const redraw = (): void => preview.setLook(chosen);

  const validate = (): boolean => {
    preview.setName(input.value.replace(/\s+/g, ' ').trim() || tr('Your ship', 'Tu barco'));
    counter.textContent = `${input.value.length}/${MAX_SHIP_NAME}`;
    const checked = checkShipName(input.value);
    problem.textContent = checked.ok
      ? ''
      : checked.reason === 'not_allowed'
        ? tr("That name isn't allowed", 'Ese nombre no está permitido')
        : checked.reason === 'empty'
          ? tr('Give your ship a name', 'Ponle nombre a tu barco')
          : tr(`Max ${MAX_SHIP_NAME} characters`, `Máximo ${MAX_SHIP_NAME} caracteres`);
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
          const xpNeeded = RANKS[piece.level - 1]?.minXp ?? 0;
          toast(tr(`Unlocks at Rank ${piece.level} (${xpNeeded} XP)`, `Se desbloquea en el rango ${piece.level} (${xpNeeded} XP)`), 'lock');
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

  const skip = el('button', 'secondary', tr('Back', 'Volver'));
  skip.addEventListener('click', onSkip);

  validate();
  redraw();

  return el(
    'section',
    'poll shipyard',
    el('div', 'header', el('span', '', tr('Build your ship', 'Construye tu barco')), langButton(), skip),
    // Ocupa la pantalla entera: el barco a un lado y los controles al otro (uno sobre otro en vertical).
    el(
      'div',
      'shipyard-body',
      preview.element,
      el(
        'div',
        'shipyard-form',
        el('div', 'name-row', el('label', '', tr('Name', 'Nombre')), input, counter),
        problem,
        row('color', tr('Color', 'Color')),
        row('hull', tr('Hull', 'Casco')),
        row('sail', tr('Sail', 'Vela')),
        row('flag', tr('Flag', 'Bandera')),
        launch
      )
    )
  );
};

const pieceButton = (slot: keyof ShipLook, piece: Piece, unlocked: boolean): HTMLButtonElement => {
  if (slot === 'color') {
    const swatch = el('button', `swatch${unlocked ? '' : ' locked-swatch'}`, unlocked ? '' : icon('lock'));
    swatch.style.background = SHIP_COLORS[piece.id] ?? '#ffffff';
    swatch.setAttribute('aria-label', unlocked ? pieceName(piece.label) : `${pieceName(piece.label)} (${tr('locked', 'bloqueado')})`);
    return swatch;
  }
  return el('button', `piece${unlocked ? '' : ' locked'}`, unlocked ? pieceName(piece.label) : labeled('lock', pieceName(piece.label)));
};
