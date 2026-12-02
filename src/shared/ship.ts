// Barco persistente: aspecto por defecto y validación del nombre. Sin dependencias.

export const MAX_SHIP_NAME = 20;

export type ShipLook = {
  hull: string;
  color: string;
  sail: string;
  flag: string;
};

/** Piezas del conjunto básico (nivel 1). Las demás se desbloquean con XP. */
export const BASIC_PIECES = {
  hull: ['sloop'],
  color: ['red', 'blue', 'green', 'yellow', 'purple', 'orange'],
  sail: ['square'],
  flag: ['plain'],
} as const;

export const DEFAULT_LOOK: ShipLook = {
  hull: 'sloop',
  color: 'blue',
  sail: 'square',
  flag: 'plain',
};

// Listas cortas e intencionadamente conservadoras; se ampliarán durante las pruebas.
// Fuertes: se bloquean aunque estén dentro de otra palabra.
const BANNED_ANYWHERE = [
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'pussy',
  'whore',
  'slut',
  'nazi',
  'nigg',
  'fagg',
  'mierda',
];
// Solo si aparecen como palabra completa (evita bloquear Peacock, Penelope, Dickens...).
const BANNED_WHOLE_WORD = ['dick', 'cock', 'rape', 'puta', 'pene', 'coño'];

const normalize = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[0@]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/[^a-zñ]/g, '');

export const isNameClean = (name: string): boolean => {
  const flat = normalize(name);
  if (BANNED_ANYWHERE.some((word) => flat.includes(word))) return false;
  const words = name.toLowerCase().split(/[\s_-]+/).map(normalize);
  return !words.some((word) => BANNED_WHOLE_WORD.includes(word));
};

export type NameCheck =
  | { ok: true; name: string }
  | { ok: false; reason: 'empty' | 'too_long' | 'not_allowed' };

export const checkShipName = (raw: string): NameCheck => {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name.length === 0) return { ok: false, reason: 'empty' };
  if (name.length > MAX_SHIP_NAME) return { ok: false, reason: 'too_long' };
  if (!isNameClean(name)) return { ok: false, reason: 'not_allowed' };
  return { ok: true, name };
};

/** Nombre por defecto al unirse por primera vez, siempre válido y de ≤ 20 caracteres. */
export const defaultShipName = (username: string): string => {
  const candidate = `SS ${username}`.slice(0, MAX_SHIP_NAME);
  return isNameClean(candidate) ? candidate : 'SS Unnamed';
};

export const isBasicLook = (look: ShipLook): boolean =>
  (BASIC_PIECES.hull as readonly string[]).includes(look.hull) &&
  (BASIC_PIECES.color as readonly string[]).includes(look.color) &&
  (BASIC_PIECES.sail as readonly string[]).includes(look.sail) &&
  (BASIC_PIECES.flag as readonly string[]).includes(look.flag);

export type Piece = { id: string; label: string; level: number };

/** Todas las piezas y el nivel de rango al que se desbloquean (nivel 1 = desde el principio). */
export const PIECES: Record<keyof ShipLook, readonly Piece[]> = {
  hull: [
    { id: 'sloop', label: 'Sloop', level: 1 },
    { id: 'frigate', label: 'Frigate', level: 4 },
  ],
  color: [
    { id: 'red', label: 'Red', level: 1 },
    { id: 'blue', label: 'Blue', level: 1 },
    { id: 'green', label: 'Green', level: 1 },
    { id: 'yellow', label: 'Yellow', level: 1 },
    { id: 'purple', label: 'Purple', level: 1 },
    { id: 'orange', label: 'Orange', level: 1 },
    { id: 'teal', label: 'Teal', level: 3 },
    { id: 'gold', label: 'Gold', level: 6 },
  ],
  sail: [
    { id: 'square', label: 'Square', level: 1 },
    { id: 'striped', label: 'Striped', level: 2 },
  ],
  flag: [
    { id: 'plain', label: 'Plain', level: 1 },
    { id: 'skull', label: 'Skull', level: 5 },
  ],
};

/** ¿Existe cada pieza y está desbloqueada para un jugador de ese nivel? */
export const isLookUnlocked = (look: ShipLook, level: number): boolean =>
  (Object.keys(PIECES) as (keyof ShipLook)[]).every((slot) =>
    PIECES[slot].some((piece) => piece.id === look[slot] && piece.level <= level)
  );

/** Piezas que se desbloquean justo al llegar a un nivel (para el aviso de ascenso). */
export const piecesUnlockedAt = (level: number): Piece[] =>
  (Object.keys(PIECES) as (keyof ShipLook)[]).flatMap((slot) =>
    PIECES[slot].filter((piece) => piece.level === level && level > 1)
  );
