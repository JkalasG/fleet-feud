// Reglas del mar: tamaño, coordenadas y áreas. Sin dependencias: se puede probar con Node.

export type Cell = { x: number; y: number };

export const CELLS_PER_SHIP = 6;
export const MIN_SEA_SIZE = 10;
export const MAX_SEA_SIZE = 64;

/** Lado del mar cuadrado para `ships` barcos: ~6 casillas por barco, mínimo 10×10. */
export const seaSizeFor = (ships: number): number => {
  const wanted = Math.ceil(Math.sqrt(Math.max(0, ships) * CELLS_PER_SHIP));
  return Math.min(MAX_SEA_SIZE, Math.max(MIN_SEA_SIZE, wanted));
};

export const cellKey = (cell: Cell): string => `${cell.x},${cell.y}`;

export const parseCellKey = (key: string): Cell | null => {
  const parts = key.split(',');
  if (parts.length !== 2) return null;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  return { x, y };
};

export const inBounds = (cell: Cell, size: number): boolean =>
  Number.isInteger(cell.x) &&
  Number.isInteger(cell.y) &&
  cell.x >= 0 &&
  cell.y >= 0 &&
  cell.x < size &&
  cell.y < size;

const columnLetters = (index: number): string => {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
};

/** Etiqueta tipo ajedrez para comentar coordenadas: (5,6) → "F7". */
export const cellLabel = (cell: Cell): string =>
  `${columnLetters(cell.x)}${cell.y + 1}`;

/** Inverso de cellLabel. Devuelve null si el texto no es una coordenada válida. */
export const parseCellLabel = (label: string): Cell | null => {
  const match = /^([A-Za-z]{1,2})(\d{1,3})$/.exec(label.trim());
  if (!match) return null;
  const letters = (match[1] ?? '').toUpperCase();
  const row = Number(match[2]);
  if (row < 1) return null;
  let x = 0;
  for (const ch of letters) x = x * 26 + (ch.charCodeAt(0) - 64);
  return { x: x - 1, y: row - 1 };
};

export type Offset = readonly [number, number];

const square = (from: number, to: number): Offset[] => {
  const out: Offset[] = [];
  for (let dy = from; dy <= to; dy++) {
    for (let dx = from; dx <= to; dx++) out.push([dx, dy]);
  }
  return out;
};

const axisTips = (distance: number): Offset[] => [
  [distance, 0],
  [-distance, 0],
  [0, distance],
  [0, -distance],
];

export const SHAPES = {
  single: [[0, 0]] as Offset[],
  line3: [
    [-1, 0],
    [0, 0],
    [1, 0],
  ] as Offset[],
  cross5: [[0, 0], ...axisTips(1)] as Offset[],
  square3: square(-1, 1),
  diamond13: [
    [0, 0],
    ...axisTips(1),
    ...axisTips(2),
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as Offset[],
  /** 3×3 más las cuatro puntas a distancia 2 (cruz grande). */
  bigCross: [...square(-1, 1), ...axisTips(2)] as Offset[],
  /** 4×4: al ser par, el centro queda arriba a la izquierda de la zona. */
  square4: square(-1, 2),
  square5: square(-2, 2),
  /** 5×5 más las cuatro puntas a distancia 3. */
  square5Tips: [...square(-2, 2), ...axisTips(3)] as Offset[],
} as const;

export type ShapeName = keyof typeof SHAPES;

/** Casillas cubiertas por una forma centrada en `center`; las que caen fuera del mar se ignoran. */
export const areaCells = (
  center: Cell,
  shape: ShapeName,
  size: number
): Cell[] => {
  const out: Cell[] = [];
  for (const [dx, dy] of SHAPES[shape]) {
    const cell = { x: center.x + dx, y: center.y + dy };
    if (inBounds(cell, size)) out.push(cell);
  }
  return out;
};
