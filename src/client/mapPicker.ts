// Selector de mapa: ventana con los diseños de fondo del mar 3D (el de lava es el principal).
import { el } from './dom.ts';
import { tr } from './i18n.ts';
import { SCENE_THEMES, type SceneTheme } from './seaView.ts';

type MapInfo = {
  emoji: string;
  name: () => string;
  hint: () => string;
  /** Colores de la miniatura: agua y tierra (o hielo). */
  colors: [string, string];
};

const MAPS: Record<SceneTheme, MapInfo> = {
  lava: {
    emoji: '🌋',
    name: () => tr('Lava and ruins', 'Lava y ruinas'),
    hint: () => tr('Main map: volcanoes, ancient ruins and torches', 'Mapa principal: volcanes, ruinas antiguas y antorchas'),
    colors: ['#0f6688', '#ff7a1a'],
  },
  archipelago: {
    emoji: '🏝️',
    name: () => tr('Archipelago', 'Archipiélago'),
    hint: () => tr('Scattered islands and a lighthouse', 'Islas dispersas y un faro'),
    colors: ['#25c4d6', '#f3e2ab'],
  },
  canyon: {
    emoji: '⛰️',
    name: () => tr('Canyon', 'Cañón'),
    hint: () => tr('A strait between tall cliffs', 'Un estrecho entre acantilados'),
    colors: ['#1587c4', '#b89d76'],
  },
  atoll: {
    emoji: '🌴',
    name: () => tr('Atoll', 'Atolón'),
    hint: () => tr('A ring of sand and palm trees', 'Un anillo de arena y palmeras'),
    colors: ['#3ed8d2', '#62c46a'],
  },
  graveyard: {
    emoji: '☠️',
    name: () => tr('Shipwreck graveyard', 'Cementerio de barcos'),
    hint: () => tr('Icebergs, whirlpools and mines', 'Icebergs, remolinos y minas'),
    colors: ['#146a93', '#e2f6ff'],
  },
};

export const showMapPicker = (current: SceneTheme, onPick: (theme: SceneTheme) => void): void => {
  const close = el('button', 'secondary', tr('Close', 'Cerrar'));
  const overlay = el('div', 'modal');
  const options = SCENE_THEMES.map((theme) => {
    const info = MAPS[theme];
    const swatch = el('span', 'map-swatch', info.emoji);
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
