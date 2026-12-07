// Modo práctica: tú y 4 fantasmas aliados contra 5 fantasmas enemigos, por turnos y sin esperas.
// Motor puro (sin red ni DOM) para poder probarlo con Node. Nada de esto toca al servidor.
import { areaCells, cellKey, inBounds, MIN_SEA_SIZE, type Cell } from './sea.ts';

/** El mismo tamaño mínimo que la partida real. */
export const PRACTICE_SIZE = MIN_SEA_SIZE;
/** Barcos por equipo, contando el tuyo. */
export const TEAM_SIZE = 5;
/** Zona que revela un escaneo del espía. */
export const SCAN_SHAPE = 'cross5';

export type GhostShip = { cell: Cell; name: string; alive: boolean };

export type PracticeShot = Cell & {
  result: 'water' | 'hit';
  by: 'you' | 'ally' | 'enemy';
  /** Nombre del barco hundido, solo en impactos. */
  shipName?: string;
};

export type Practice = {
  size: number;
  /** El primero es el tuyo; el resto, aliados fantasma. */
  mine: GhostShip[];
  enemies: GhostShip[];
  shotsAtEnemy: PracticeShot[];
  shotsAtMine: PracticeShot[];
  /** Fantasmas enemigos descubiertos con un escaneo. */
  spotted: Cell[];
  scanned: Cell[];
  turn: number;
};

export type Layout = { mine: Cell[]; enemy: Cell[] };

/** Huella de una colocación, sin importar el orden: sirve para no repetirla dos veces seguidas. */
export const layoutSignature = (cells: Cell[]): string =>
  cells
    .map(cellKey)
    .sort()
    .join('|');

export type LayoutMemory = { mine: string; enemy: string };

const randomCells = (random: () => number, count: number, size: number): Cell[] => {
  const taken = new Set<string>();
  const out: Cell[] = [];
  while (out.length < count) {
    const cell = { x: Math.floor(random() * size), y: Math.floor(random() * size) };
    if (taken.has(cellKey(cell))) continue;
    taken.add(cellKey(cell));
    out.push(cell);
  }
  return out;
};

/**
 * Colocación al azar de los dos equipos. Ninguna de las dos colocaciones puede ser igual que la de la
 * partida anterior (`previous`), cada una por separado.
 */
export const newLayout = (
  random: () => number,
  previous: LayoutMemory | null,
  size: number = PRACTICE_SIZE
): Layout => {
  const pick = (avoid: string | undefined): Cell[] => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const cells = randomCells(random, TEAM_SIZE, size);
      if (layoutSignature(cells) !== avoid) return cells;
    }
    return randomCells(random, TEAM_SIZE, size);
  };
  return { mine: pick(previous?.mine), enemy: pick(previous?.enemy) };
};

const ALLY_NAMES = ['Blue Heron', 'Salt Wind', 'Brass Gull', 'Calm Tide'];
const ENEMY_NAMES = ['Black Kraken', 'Rusty Fang', 'Storm Crow', 'Iron Tide', 'Night Shark'];

export const createPractice = (layout: Layout, playerName: string): Practice => ({
  size: PRACTICE_SIZE,
  mine: layout.mine.map((cell, index) => ({
    cell,
    name: index === 0 ? playerName : (ALLY_NAMES[index - 1] ?? `Ally ${index}`),
    alive: true,
  })),
  enemies: layout.enemy.map((cell, index) => ({
    cell,
    name: ENEMY_NAMES[index] ?? `Ghost ${index + 1}`,
    alive: true,
  })),
  shotsAtEnemy: [],
  shotsAtMine: [],
  spotted: [],
  scanned: [],
  turn: 0,
});

export type PracticeError = 'already_shot' | 'out_of_bounds' | 'cell_taken' | 'cell_shot' | 'ship_sunk' | 'not_sunk';

export class PracticeRuleError extends Error {
  readonly code: PracticeError;
  constructor(code: PracticeError) {
    super(code);
    this.code = code;
  }
}

export const playerAlive = (practice: Practice): boolean => practice.mine[0]?.alive === true;

/** 'A' si ganas, 'B' si pierdes y null si sigue la partida. */
export const outcomeOf = (practice: Practice): 'A' | 'B' | null => {
  if (practice.enemies.every((ship) => !ship.alive)) return 'A';
  if (practice.mine.every((ship) => !ship.alive)) return 'B';
  return null;
};

const fire = (
  shots: PracticeShot[],
  fleet: GhostShip[],
  cell: Cell,
  by: PracticeShot['by']
): PracticeShot => {
  const target = fleet.find((ship) => ship.alive && ship.cell.x === cell.x && ship.cell.y === cell.y);
  if (target) target.alive = false;
  const shot: PracticeShot = target
    ? { ...cell, result: 'hit', by, shipName: target.name }
    : { ...cell, result: 'water', by };
  shots.push(shot);
  return shot;
};

const isShot = (shots: PracticeShot[], cell: Cell): boolean =>
  shots.some((shot) => shot.x === cell.x && shot.y === cell.y);

/** Dispara el jugador al mar enemigo. No avanza el turno de los fantasmas. */
export const playerShoot = (practice: Practice, cell: Cell): PracticeShot => {
  if (!playerAlive(practice)) throw new PracticeRuleError('ship_sunk');
  if (!inBounds(cell, practice.size)) throw new PracticeRuleError('out_of_bounds');
  if (isShot(practice.shotsAtEnemy, cell)) throw new PracticeRuleError('already_shot');
  return fire(practice.shotsAtEnemy, practice.enemies, cell, 'you');
};

/** Escaneo del jugador hundido: revela los fantasmas enemigos de la zona. */
export const playerScan = (practice: Practice, cell: Cell): { area: Cell[]; found: Cell[] } => {
  if (playerAlive(practice)) throw new PracticeRuleError('not_sunk');
  if (!inBounds(cell, practice.size)) throw new PracticeRuleError('out_of_bounds');
  const area = areaCells(cell, SCAN_SHAPE, practice.size);
  const scanned = new Set(practice.scanned.map(cellKey));
  const spotted = new Set(practice.spotted.map(cellKey));
  const found: Cell[] = [];
  for (const spot of area) {
    if (!scanned.has(cellKey(spot))) practice.scanned.push(spot);
    const ship = practice.enemies.find((enemy) => enemy.alive && cellKey(enemy.cell) === cellKey(spot));
    if (ship && !spotted.has(cellKey(spot))) {
      practice.spotted.push(spot);
      found.push(spot);
    }
  }
  return { area, found };
};

/** Mueve tu barco a una casilla libre de tu mar. */
export const playerMove = (practice: Practice, to: Cell): { from: Cell; to: Cell } => {
  const me = practice.mine[0];
  if (!me || !me.alive) throw new PracticeRuleError('ship_sunk');
  if (!inBounds(to, practice.size)) throw new PracticeRuleError('out_of_bounds');
  if (practice.mine.some((ship) => cellKey(ship.cell) === cellKey(to))) throw new PracticeRuleError('cell_taken');
  if (isShot(practice.shotsAtMine, to)) throw new PracticeRuleError('cell_shot');
  const from = me.cell;
  me.cell = to;
  return { from, to };
};

const unshot = (shots: PracticeShot[], size: number): Cell[] => {
  const done = new Set(shots.map(cellKey));
  const out: Cell[] = [];
  for (let x = 0; x < size; x += 1) {
    for (let y = 0; y < size; y += 1) if (!done.has(cellKey({ x, y }))) out.push({ x, y });
  }
  return out;
};

const choose = <T>(items: T[], random: () => number): T | undefined =>
  items[Math.floor(random() * items.length)];

/**
 * Turno de los fantasmas: cada aliado vivo dispara al mar enemigo (prefiere los descubiertos) y, si la
 * partida sigue, cada enemigo vivo dispara a tu mar. Devuelve los disparos que ocurrieron.
 */
export const ghostTurn = (practice: Practice, random: () => number): PracticeShot[] => {
  practice.turn += 1;
  const made: PracticeShot[] = [];

  for (const ally of practice.mine.slice(1)) {
    if (!ally.alive || outcomeOf(practice)) continue;
    const known = practice.spotted.filter(
      (cell) => !isShot(practice.shotsAtEnemy, cell)
    );
    const options = known.length > 0 ? known : unshot(practice.shotsAtEnemy, practice.size);
    const cell = choose(options, random);
    if (cell) made.push(fire(practice.shotsAtEnemy, practice.enemies, cell, 'ally'));
  }

  for (const enemy of practice.enemies) {
    if (!enemy.alive || outcomeOf(practice)) continue;
    const cell = choose(unshot(practice.shotsAtMine, practice.size), random);
    if (cell) made.push(fire(practice.shotsAtMine, practice.mine, cell, 'enemy'));
  }
  return made;
};
