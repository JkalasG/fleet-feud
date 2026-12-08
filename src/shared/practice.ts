// Modo rápido (práctica): tú y 29 fantasmas aliados contra 30 fantasmas enemigos, por turnos y sin esperas.
// Mismas reglas de combate que la partida real (vida, daño de 1 a 5), pero sin recarga ni límites.
// Motor puro (sin red ni DOM) para poder probarlo con Node. Nada de esto toca al servidor.
import { damageAt, isDamage, MAX_HP } from './rules.ts';
import { areaCells, cellKey, inBounds, MIN_SEA_SIZE, type Cell } from './sea.ts';

/** El mismo tamaño mínimo que la partida real. */
export const PRACTICE_SIZE = MIN_SEA_SIZE;
/** Barcos por equipo, contando el tuyo. */
export const TEAM_SIZE = 30;
/** Fantasmas de cada bando que contestan tras tu jugada: si dispararan todos, la partida duraría un suspiro. */
export const SHOOTERS_PER_TURN = 3;
/** Daño de cada impacto dirigido a tu barco: con 15 de vida aguantas cinco. */
export const AIMED_DAMAGE = 3;

/**
 * ¿Apuntan a tu barco después de tu jugada número `turn`? Tras la primera, siempre; tras la tercera, solo si no te
 * moviste; y a partir de la décima, una de cada cuatro. El resto de disparos enemigos nunca caen sobre ti.
 */
export const aimsAtPlayer = (turn: number, dodged: boolean): boolean => {
  if (turn === 1) return true;
  if (turn === 3) return !dodged;
  return turn >= 10 && (turn - 10) % 4 === 0;
};
/** Zona que revela un escaneo del espía. */
export const SCAN_SHAPE = 'cross5';

export type GhostShip = { cell: Cell; name: string; hp: number; alive: boolean };

/** Una casilla disparada: un solo registro por casilla, que un barco tocado va actualizando. */
export type PracticeShot = Cell & {
  result: 'water' | 'hit';
  by: 'you' | 'ally' | 'enemy';
  /** Nombre del barco tocado, solo en impactos. */
  shipName?: string;
  /** Daño del último impacto y vida que le queda al barco (0 si está hundido), solo en impactos. */
  damage?: number;
  hp?: number;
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
  /** Puntos de daño que has causado tú (no tus aliados). */
  damageDealt: number;
  turn: number;
  /** Te han alcanzado y no te has movido desde entonces. */
  underFire: boolean;
  /** Te moviste después de un impacto. */
  dodged: boolean;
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

const ALLY_FIRST = ['Blue', 'Salt', 'Brass', 'Calm', 'Golden', 'Swift'];
const ALLY_LAST = ['Heron', 'Wind', 'Gull', 'Tide', 'Dolphin'];
const ENEMY_FIRST = ['Black', 'Rusty', 'Storm', 'Iron', 'Night', 'Grim'];
const ENEMY_LAST = ['Kraken', 'Fang', 'Crow', 'Shark', 'Skull'];

/** Nombre distinto para cada barco de un equipo (hasta 30: 6 y 5 no tienen divisores comunes). */
const ghostName = (first: string[], last: string[], index: number): string =>
  `${first[index % first.length]} ${last[index % last.length]}`;

export const createPractice = (layout: Layout, playerName: string): Practice => ({
  size: PRACTICE_SIZE,
  mine: layout.mine.map((cell, index) => ({
    cell,
    name: index === 0 ? playerName : ghostName(ALLY_FIRST, ALLY_LAST, index - 1),
    hp: MAX_HP,
    alive: true,
  })),
  enemies: layout.enemy.map((cell, index) => ({
    cell,
    name: ghostName(ENEMY_FIRST, ENEMY_LAST, index),
    hp: MAX_HP,
    alive: true,
  })),
  shotsAtEnemy: [],
  shotsAtMine: [],
  spotted: [],
  scanned: [],
  damageDealt: 0,
  turn: 0,
  underFire: false,
  dodged: false,
});

export type PracticeError =
  | 'already_shot'
  | 'out_of_bounds'
  | 'cell_taken'
  | 'cell_shot'
  | 'ship_sunk'
  | 'not_sunk'
  | 'invalid';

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

const sameCell = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;

/** Dispara a una casilla: un impacto resta vida (y hunde al llegar a 0) y el agua queda marcada. */
const fire = (
  shots: PracticeShot[],
  fleet: GhostShip[],
  cell: Cell,
  by: PracticeShot['by'],
  damage: number
): PracticeShot => {
  const target = fleet.find((ship) => ship.alive && sameCell(ship.cell, cell));
  if (!target) {
    const water: PracticeShot = { ...cell, result: 'water', by };
    shots.push(water);
    return water;
  }
  target.hp = Math.max(0, target.hp - damage);
  if (target.hp === 0) target.alive = false;
  const hit: PracticeShot = { ...cell, result: 'hit', by, shipName: target.name, damage, hp: target.hp };
  const index = shots.findIndex((shot) => sameCell(shot, cell));
  if (index >= 0) shots[index] = hit;
  else shots.push(hit);
  return hit;
};

/** ¿Hay algún disparo en la casilla? (Mover el barco ahí no se puede.) */
const isShot = (shots: PracticeShot[], cell: Cell): boolean => shots.some((shot) => sameCell(shot, cell));

/** Casilla cerrada: agua o restos de un barco hundido. La de un barco que sigue a flote se puede volver a disparar. */
const isClosedShot = (shot: PracticeShot): boolean => shot.result === 'water' || (shot.hp ?? 0) <= 0;

const isClosed = (shots: PracticeShot[], cell: Cell): boolean => {
  const shot = shots.find((candidate) => sameCell(candidate, cell));
  return shot !== undefined && isClosedShot(shot);
};

/** Casillas con un barco tocado que sigue a flote: los fantasmas las rematan. */
const wounded = (shots: PracticeShot[]): Cell[] =>
  shots.filter((shot) => shot.result === 'hit' && (shot.hp ?? 0) > 0).map((shot) => ({ x: shot.x, y: shot.y }));

/** Dispara el jugador al mar enemigo con el daño que marcó el termómetro. No avanza el turno de los fantasmas. */
export const playerShoot = (practice: Practice, cell: Cell, damage: number): PracticeShot => {
  if (!isDamage(damage)) throw new PracticeRuleError('invalid');
  if (!playerAlive(practice)) throw new PracticeRuleError('ship_sunk');
  if (!inBounds(cell, practice.size)) throw new PracticeRuleError('out_of_bounds');
  if (isClosed(practice.shotsAtEnemy, cell)) throw new PracticeRuleError('already_shot');
  const before = practice.enemies.find((ship) => ship.alive && sameCell(ship.cell, cell))?.hp ?? 0;
  const shot = fire(practice.shotsAtEnemy, practice.enemies, cell, 'you', damage);
  practice.damageDealt += Math.min(damage, before);
  return shot;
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
  if (practice.underFire) practice.dodged = true;
  practice.underFire = false;
  // Si te habían tocado, esa marca deja de ser cierta: la casilla vieja pasa a ser agua para los fantasmas.
  const old = practice.shotsAtMine.findIndex((shot) => sameCell(shot, from) && shot.result === 'hit');
  if (old >= 0) practice.shotsAtMine[old] = { x: from.x, y: from.y, result: 'water', by: practice.shotsAtMine[old]?.by ?? 'enemy' };
  return { from, to };
};

/** Casillas que todavía se pueden disparar, columna a columna. */
const openCells = (shots: PracticeShot[], size: number): Cell[] => {
  const closed = new Set(shots.filter(isClosedShot).map(cellKey));
  const out: Cell[] = [];
  for (let x = 0; x < size; x += 1) {
    for (let y = 0; y < size; y += 1) if (!closed.has(cellKey({ x, y }))) out.push({ x, y });
  }
  return out;
};

const choose = <T>(items: T[], random: () => number): T | undefined =>
  items[Math.floor(random() * items.length)];

/** Daño de un fantasma: donde se pararía el indicador del termómetro en un instante al azar. */
const ghostDamage = (random: () => number): number => damageAt(random());

/**
 * Turno de los fantasmas: hasta SHOOTERS_PER_TURN aliados vivos disparan al mar enemigo (primero los barcos tocados
 * y los descubiertos) y, si la partida sigue, otros tantos enemigos disparan a tu mar (primero a tus barcos
 * tocados). Devuelve los disparos que ocurrieron.
 */
export const ghostTurn = (practice: Practice, random: () => number): PracticeShot[] => {
  practice.turn += 1;
  const made: PracticeShot[] = [];

  const afloat = (fleet: GhostShip[]): GhostShip[] => fleet.filter((ship) => ship.alive).slice(0, SHOOTERS_PER_TURN);

  for (const ally of afloat(practice.mine.slice(1))) {
    if (!ally.alive || outcomeOf(practice)) continue;
    const known = [
      ...wounded(practice.shotsAtEnemy),
      ...practice.spotted.filter((cell) => !isClosed(practice.shotsAtEnemy, cell)),
    ];
    const options = known.length > 0 ? known : openCells(practice.shotsAtEnemy, practice.size);
    const cell = choose(options, random);
    if (cell) made.push(fire(practice.shotsAtEnemy, practice.enemies, cell, 'ally', ghostDamage(random)));
  }

  const me = practice.mine[0];
  const notMe = (cell: Cell): boolean => !me || !sameCell(me.cell, cell);
  let aim = me?.alive === true && aimsAtPlayer(practice.turn, practice.dodged);

  for (const enemy of afloat(practice.enemies)) {
    if (!enemy.alive || outcomeOf(practice)) continue;
    if (aim && me) {
      aim = false;
      practice.underFire = true;
      made.push(fire(practice.shotsAtMine, practice.mine, me.cell, 'enemy', AIMED_DAMAGE));
      continue;
    }
    const hunted = wounded(practice.shotsAtMine).filter(notMe);
    const cell = choose(hunted.length > 0 ? hunted : openCells(practice.shotsAtMine, practice.size).filter(notMe), random);
    if (cell) made.push(fire(practice.shotsAtMine, practice.mine, cell, 'enemy', ghostDamage(random)));
  }
  return made;
};
