// Contrato común del mar: el tablero 2D y la escena 3D lo cumplen, así que se pueden intercambiar.
import type { Cell } from '../shared/sea.ts';
import { MAX_HP } from '../shared/rules.ts';
import type { Side } from '../shared/victory.ts';
import { icon } from './icons.ts';

export type Ally = Cell & { alive: boolean; hp: number };

/** Diseño del mapa de fondo del mar 3D. Lo elige el jugador (el 2D lo ignora). */
export type SceneTheme = 'lava' | 'archipelago' | 'canyon' | 'atoll' | 'graveyard';

/** El primero es el mapa principal (el que se usa si el jugador no ha elegido otro). */
export const SCENE_THEMES: SceneTheme[] = ['lava', 'archipelago', 'canyon', 'atoll', 'graveyard'];
export const DEFAULT_THEME: SceneTheme = 'lava';

export type BoardData = {
  size: number;
  /** Rótulo del mar ("ENEMIGO", "ALIADO"), que se muestra pegado a su tablero. */
  title: string;
  /** Bando del jugador, para colorear a los aliados. */
  side: Side;
  /** Restos de barcos hundidos (en llamas). */
  hits: Cell[];
  /** Barcos tocados que siguen a flote (los del enemigo que has alcanzado), con la vida que les queda. */
  damaged: (Cell & { hp: number })[];
  waters: Cell[];
  /** Barcos enemigos descubiertos por espionaje. */
  spotted: Cell[];
  /** Casillas ya revisadas por espías. */
  scanned: Cell[];
  /** Aliados visibles (solo en "Mi mar"). */
  allies: Ally[];
  /** Tu propio barco (solo se dibuja en "Mi mar"). */
  mine: Cell | null;
  /** Vida de tu propio barco (solo en "Mi mar"). */
  mineHp: number;
  /**
   * Solo en el mar enemigo y si se puede disparar (`null` para espías). El 3D hace salir los disparos de tu barco, en el
   * tablero aliado; el 2D los hace salir de esta columna (de 0 al tamaño del mar), por debajo del tablero.
   */
  gunner: number | null;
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
  | { kind: 'shot'; cells: (Cell & { result: 'water' | 'hit'; damage?: number; hp?: number })[] }
  | { kind: 'scan'; cells: Cell[] }
  | { kind: 'move'; from: Cell; to: Cell }
  /** Disparos enemigos que caen en tu mar; `onYou` marca el que alcanza tu barco. */
  | { kind: 'incoming'; cells: (Cell & { result: 'water' | 'hit'; damage?: number; onYou: boolean })[] };

/** Un tablero suelto (lo usa el 2D, que dibuja cada mar en su propio recuadro). */
export type SeaView = {
  element: HTMLElement;
  draw: (data: BoardData) => void;
  /** Animación breve; se resuelve cuando termina. */
  play: (effect: SeaEffect) => Promise<void>;
  /** Cambia el diseño del mapa de fondo (el tablero 2D no lo usa). */
  setTheme: (theme: SceneTheme) => void;
  /** Libera listeners, bucles y memoria al cambiar de pantalla. */
  dispose: () => void;
};

/** Los dos mares de la partida: el de los contrincantes (donde se dispara) y el propio (donde se mueve tu barco). */
export type BoardKey = 'enemy' | 'mine';

export type Duel = { enemy: BoardData; mine: BoardData };

/**
 * Los dos mares juntos en un solo mapa, uno al lado del otro y separados por una línea. El 3D los pone en la misma
 * escena (mismo océano y paisaje); el 2D, en un solo marco con los dos tableros.
 */
export type DuelView = {
  element: HTMLElement;
  draw: (duel: Duel) => void;
  /** Animación breve (los disparos y escaneos van al mar enemigo, el movimiento al propio); se resuelve al terminar. */
  play: (effect: SeaEffect) => Promise<void>;
  /** Cambia el diseño del mapa de fondo (el 2D no lo usa). */
  setTheme: (theme: SceneTheme) => void;
  /** Libera listeners, bucles y memoria al cambiar de pantalla. */
  dispose: () => void;
};

export const emptyBoard = (size: number, side: Side): BoardData => ({
  size,
  title: '',
  side,
  hits: [],
  damaged: [],
  waters: [],
  spotted: [],
  scanned: [],
  allies: [],
  mine: null,
  mineHp: MAX_HP,
  gunner: null,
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

/** Rellena el rótulo de un mar: su icono (mira para el enemigo, ancla para el aliado), el texto y el color de su bando. */
export const fillTag = (node: HTMLElement, key: BoardKey, data: BoardData): void => {
  node.replaceChildren(icon(key === 'enemy' ? 'crosshair' : 'anchor'), data.title);
  node.style.setProperty('--tag', tagColor(key, data.side));
};

/** Color del rótulo de cada mar: el de tu bando para el aliado y el del contrario para el enemigo. */
export const tagColor = (key: BoardKey, side: Side): string =>
  SIDE_COLORS[key === 'mine' ? side : side === 'A' ? 'B' : 'A'];
