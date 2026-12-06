// Contrato común del mar: el tablero 2D y la escena 3D lo cumplen, así que se pueden intercambiar.
import type { Cell } from '../shared/sea.ts';
import type { Side } from '../shared/victory.ts';

export type Ally = Cell & { alive: boolean };

/** Mapa de fondo del mar 3D (el 2D lo ignora). Cambia cada día. */
export type SceneTheme = 'archipelago' | 'canyon' | 'atoll' | 'graveyard';

export const SCENE_THEMES: SceneTheme[] = ['archipelago', 'canyon', 'atoll', 'graveyard'];

/** Mapa del día: siempre el mismo para un día dado (el texto de la fecha decide). */
export const themeForDay = (day: string): SceneTheme => {
  let hash = 0;
  for (const character of day) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return SCENE_THEMES[hash % SCENE_THEMES.length] ?? 'archipelago';
};

export type BoardData = {
  size: number;
  /** Bando del jugador, para colorear a los aliados. */
  side: Side;
  /** Mapa de fondo (solo lo usa el mar 3D). */
  theme: SceneTheme;
  hits: Cell[];
  waters: Cell[];
  /** Barcos enemigos descubiertos por espionaje. */
  spotted: Cell[];
  /** Casillas ya revisadas por espías. */
  scanned: Cell[];
  /** Aliados visibles (solo en "Mi mar"). */
  allies: Ally[];
  /** Tu propio barco (solo se dibuja en "Mi mar"). */
  mine: Cell | null;
  /** Color de tu barco (nombre de pieza básica). */
  mineColor: string;
  /** Si tu barco ha sido localizado, el anillo se pone rojo. */
  mineSpotted: boolean;
  /** Si está desactivado, el mar no tiene niebla (tu propio mar se ve entero). */
  fog: boolean;
  /** Casillas no válidas como destino (ocupadas o ya disparadas), se oscurecen. */
  dim: Cell[];
  selected: Cell | null;
  /** Casillas que cubriría la acción si la confirmas. */
  preview: Cell[];
};

export type SeaEffect =
  | { kind: 'shot'; cells: (Cell & { result: 'water' | 'hit' })[] }
  | { kind: 'scan'; cells: Cell[] }
  | { kind: 'move'; from: Cell; to: Cell };

export type SeaView = {
  element: HTMLElement;
  draw: (data: BoardData) => void;
  /** Animación breve; se resuelve cuando termina. */
  play: (effect: SeaEffect) => Promise<void>;
  /** Libera listeners, bucles y memoria al cambiar de pantalla. */
  dispose: () => void;
};

export const emptyBoard = (size: number, side: Side, theme: SceneTheme = 'archipelago'): BoardData => ({
  size,
  side,
  theme,
  hits: [],
  waters: [],
  spotted: [],
  scanned: [],
  allies: [],
  mine: null,
  mineColor: 'blue',
  mineSpotted: false,
  fog: true,
  dim: [],
  selected: null,
  preview: [],
});

/** Colores de las piezas básicas del barco (el nombre viaja en `ShipLook.color`). */
export const SHIP_COLORS: Record<string, string> = {
  red: '#ff4d6d',
  blue: '#4d8dff',
  green: '#3ddc97',
  yellow: '#ffd23f',
  purple: '#b794f6',
  orange: '#ff9f43',
  teal: '#2bd4c0',
  gold: '#f5c542',
};

export const SIDE_COLORS: Record<Side, string> = { A: '#ff6b57', B: '#5cc8ff' };
