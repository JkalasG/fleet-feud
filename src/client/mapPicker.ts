// Selector de mapa: ventana con los diseños de fondo del mar 3D (el de lava es el principal).
import { RANKS } from '../shared/progression.ts';
import { el, toast } from './dom.ts';
import { tr } from './i18n.ts';
import { icon, labeled, type IconName } from './icons.ts';
import { MAP_LEVEL } from './maps.ts';
import { SCENE_THEMES, type SceneTheme } from './seaView.ts';

type MapInfo = {
  symbol: IconName;
  name: () => string;
  hint: () => string;
  /** Colores de la miniatura: agua y tierra (o hielo). */
  colors: [string, string];
};

const MAPS: Record<SceneTheme, MapInfo> = {
  lava: {
    symbol: 'flame',
    name: () => tr('Lava and ruins', 'Lava y ruinas'),
    hint: () => tr('Main map: volcanoes, ancient ruins and torches', 'Mapa principal: volcanes, ruinas antiguas y antorchas'),
    colors: ['#0f6688', '#ff7a1a'],
  },
  archipelago: {
    symbol: 'tree-palm',
    name: () => tr('Archipelago', 'Archipiélago'),
    hint: () => tr('Scattered islands and a lighthouse', 'Islas dispersas y un faro'),
    colors: ['#166d9c', '#f3e2ab'],
  },
  canyon: {
    symbol: 'mountain',
    name: () => tr('Canyon', 'Cañón'),
    hint: () => tr('A strait between tall cliffs', 'Un estrecho entre acantilados'),
    colors: ['#143a68', '#c79e6c'],
  },
  atoll: {
    symbol: 'life-buoy',
    name: () => tr('Atoll', 'Atolón'),
    hint: () => tr('A ring of sand and palm trees', 'Un anillo de arena y palmeras'),
    colors: ['#1fa6b0', '#2a9150'],
  },
  graveyard: {
    symbol: 'skull',
    name: () => tr('Shipwreck graveyard', 'Cementerio de barcos'),
    hint: () => tr('Icebergs, whirlpools and mines', 'Icebergs, remolinos y minas'),
    colors: ['#0d3f58', '#e2f6ff'],
  },
};

export const mapName = (theme: SceneTheme): string => MAPS[theme].name();

/** Qué hay que hacer para abrir un mapa bloqueado. */
const requirement = (theme: SceneTheme): string => {
  if (theme === 'archipelago') return tr('Land your first hit to unlock', 'Acierta tu primer disparo para abrirlo');
  const level = MAP_LEVEL[theme];
  const xp = RANKS[level - 1]?.minXp ?? 0;
  return tr(`Unlocks at Rank ${level} (${xp} XP)`, `Se desbloquea en el rango ${level} (${xp} XP)`);
};

type PickerOptions = {
  current: SceneTheme;
  /** Mapa del día, siempre disponible; null en el modo rápido. */
  today: SceneTheme | null;
  isUnlocked: (theme: SceneTheme) => boolean;
  onPick: (theme: SceneTheme) => void;
};

export const showMapPicker = ({ current, today, isUnlocked, onPick }: PickerOptions): void => {
  const close = el('button', 'secondary', tr('Close', 'Cerrar'));
  const overlay = el('div', 'modal');
  const options = SCENE_THEMES.map((theme) => {
    const info = MAPS[theme];
    const open = theme === today || isUnlocked(theme);
    const swatch = el('span', 'map-swatch', icon(open ? info.symbol : 'lock'));
    swatch.style.background = `linear-gradient(135deg, ${info.colors[0]}, ${info.colors[1]})`;
    const name = theme === today ? `${info.name()} · ${tr('today', 'hoy')}` : info.name();
    const button = el(
      'button',
      `map-option${theme === current ? ' on' : ''}${open ? '' : ' locked'}`,
      swatch,
      el('strong', '', name),
      el('small', '', open ? info.hint() : labeled('lock', requirement(theme)))
    );
    button.addEventListener('click', () => {
      if (!open) {
        toast(requirement(theme), 'lock');
        return;
      }
      onPick(theme);
      overlay.remove();
    });
    return button;
  });
  overlay.append(el('div', 'modal-card', el('h3', '', tr('Choose the map', 'Elige el mapa')), el('div', 'map-grid', ...options), close));
  close.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) overlay.remove();
  });
  document.body.append(overlay);
};
