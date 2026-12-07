// Selector de mapa: ventana con los diseños de fondo del mar 3D (el de lava es el principal).
import { el } from './dom.ts';
import { tr } from './i18n.ts';
import { icon, type IconName } from './icons.ts';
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

export const showMapPicker = (current: SceneTheme, onPick: (theme: SceneTheme) => void): void => {
  const close = el('button', 'secondary', tr('Close', 'Cerrar'));
  const overlay = el('div', 'modal');
  const options = SCENE_THEMES.map((theme) => {
    const info = MAPS[theme];
    const swatch = el('span', 'map-swatch', icon(info.symbol));
    swatch.style.background = `linear-gradient(135deg, ${info.colors[0]}, ${info.colors[1]})`;
    const button = el('button', theme === current ? 'map-option on' : 'map-option', swatch, el('strong', '', info.name()), el('small', '', info.hint()));
    button.addEventListener('click', () => {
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
