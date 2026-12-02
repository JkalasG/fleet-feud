// Contrato común del mar: el tablero 2D y la escena 3D lo cumplen, así que se pueden intercambiar.
import type { Cell } from '../shared/sea.ts';
import type { Side } from '../shared/victory.ts';

export type Ally = Cell & { alive: boolean };

export type BoardData = {
  size: number;
  /** Bando del jugador, para colorear a los aliados. */
  side: Side;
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

export const emptyBoard = (size: number, side: Side): BoardData => ({
  size,
  side,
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
  red: '#e63946',
  blue: '#3a86ff',
  green: '#52b788',
  yellow: '#ffd23f',
  purple: '#9b5de5',
  orange: '#fb8500',
  teal: '#14b8a6',
  gold: '#f5c542',
};

export const SIDE_COLORS: Record<Side, string> = { A: '#ff6b4a', B: '#2ec4b6' };
