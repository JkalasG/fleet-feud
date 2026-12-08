// Modo práctica en el cliente: adapta el motor de fantasmas (shared/practice.ts) a lo que espera la pantalla de juego.
// No habla con el servidor: no da XP, ni ranking, ni rachas.
import {
  createPractice,
  ghostTurn,
  layoutSignature,
  newLayout,
  outcomeOf,
  playerMove,
  playerScan,
  playerShoot,
  PracticeRuleError,
  PRACTICE_SIZE,
  SCAN_SHAPE,
  TEAM_SIZE,
  type LayoutMemory,
  type Practice,
} from '../shared/practice.ts';
import type {
  CellRequest,
  GameState,
  IncomingShot,
  MoveResponse,
  ShipView,
  ShootRequest,
  ShootResponse,
  SpyResponse,
} from '../shared/protocol.ts';
import { MAX_HP, MAX_SHOTS } from '../shared/rules.ts';
import { DEFAULT_LOOK } from '../shared/ship.ts';
import { ClientError } from './api.ts';
import { tr } from './i18n.ts';

export type ActionApi = {
  shoot: (request: ShootRequest) => Promise<ShootResponse>;
  spy: (cell: CellRequest) => Promise<SpyResponse>;
  move: (cell: CellRequest) => Promise<MoveResponse>;
};

export type PracticeSession = {
  api: ActionApi;
  state: () => GameState;
  /** Resumen para la pantalla final. */
  summary: () => { outcome: 'A' | 'B' | null; yourSinks: number; teamSinks: number; enemySunk: number; mineSunk: number };
};

const MEMORY_KEY = 'fleet-feud:practice-layout';

const readMemory = (): LayoutMemory | null => {
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'mine' in parsed &&
      'enemy' in parsed &&
      typeof parsed.mine === 'string' &&
      typeof parsed.enemy === 'string'
    ) {
      return { mine: parsed.mine, enemy: parsed.enemy };
    }
  } catch {
    // Sin memoria: la primera partida no tiene nada con lo que repetirse.
  }
  return null;
};

const writeMemory = (memory: LayoutMemory): void => {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // Sin almacenamiento: solo se evita repetir dentro de esta sesión.
  }
};

let lastLayout: LayoutMemory | null = null;

const ruleError = (error: unknown): never => {
  if (error instanceof PracticeRuleError) {
    throw new ClientError({ status: 'error', code: error.code, message: error.code });
  }
  throw error;
};

const fakeShip = (ship: ShipView | null): ShipView =>
  ship ?? { name: tr('My ship', 'Mi barco'), look: DEFAULT_LOOK, xp: 0, streak: 0, played: 0, wins: 0 };

const toState = (practice: Practice, ship: ShipView | null): GameState => {
  const now = Date.now();
  const outcome = outcomeOf(practice);
  const me = practice.mine[0];
  const mine = me ?? { cell: { x: 0, y: 0 }, name: '', alive: false };
  const enemySunk = practice.enemies.filter((enemy) => !enemy.alive).length;
  const mineSunk = practice.mine.filter((ally) => !ally.alive).length;
  const open = outcome === null;
  const own = fakeShip(ship);
  return {
    now,
    battle: {
      day: 'practice',
      question: tr('Quick battle', 'Batalla rápida'),
      optionA: tr('Your fleet', 'Tu flota'),
      optionB: tr('Ghost fleet', 'Flota fantasma'),
      emojiA: '⚓',
      emojiB: '👻',
      suggestedBy: '',
      status: open ? 'open' : 'closed',
      endsAt: now + 3_600_000,
      countA: TEAM_SIZE,
      countB: TEAM_SIZE,
      sizeA: PRACTICE_SIZE,
      sizeB: PRACTICE_SIZE,
      percentA: Math.round((enemySunk / TEAM_SIZE) * 100),
      percentB: Math.round((mineSunk / TEAM_SIZE) * 100),
      winner: outcome ?? '',
    },
    me: {
      side: 'A',
      username: 'You',
      shipName: own.name,
      cell: mine.cell,
      alive: mine.alive,
      actionReady: true,
      nextActionAt: now,
      hp: mine.alive ? mine.hp : 0,
      maxHp: MAX_HP,
      // En el modo rápido no hay recarga: siempre puedes disparar, y los fantasmas contestan después.
      shots: MAX_SHOTS,
      maxShots: MAX_SHOTS,
      damageDealt: practice.damageDealt,
      canMove: mine.alive && open,
      spottedAt: practice.underFire && mine.alive ? now : null,
      sinks: practice.shotsAtEnemy.filter((shot) => shot.by === 'you' && shot.hp === 0).length,
      spySinks: 0,
      shotShape: 'single',
      spyShape: SCAN_SHAPE,
      bonusRatio: 1,
    },
    ship: own,
    enemy: {
      shots: practice.shotsAtEnemy.map((shot) => ({
        x: shot.x,
        y: shot.y,
        result: shot.result,
        by: shot.by === 'you' ? 'You' : 'Ally',
        at: now,
        ...(shot.shipName ? { ship: { username: 'Ghost', name: shot.shipName } } : {}),
        ...(shot.hp !== undefined ? { hp: shot.hp } : {}),
      })),
      spotted: practice.spotted
        .map((cell) => ({ cell, ship: practice.enemies.find((enemy) => enemy.cell.x === cell.x && enemy.cell.y === cell.y) }))
        .filter((entry) => entry.ship?.alive)
        .map((entry) => ({
          x: entry.cell.x,
          y: entry.cell.y,
          at: now,
          ship: { username: 'Ghost', name: entry.ship?.name ?? 'Ghost' },
        })),
      scanned: practice.scanned.map((cell) => ({ x: cell.x, y: cell.y, at: now })),
    },
    mine: {
      shots: practice.shotsAtMine.map((shot) => ({
        x: shot.x,
        y: shot.y,
        result: shot.result,
        by: 'Ghost',
        at: now,
        ...(shot.hp !== undefined ? { hp: shot.hp } : {}),
      })),
      allies: practice.mine
        .slice(1)
        .map((ally) => ({ x: ally.cell.x, y: ally.cell.y, alive: ally.alive, hp: ally.alive ? ally.hp : 0 })),
    },
    result: null,
  };
};

export const startPractice = (ship: ShipView | null): PracticeSession => {
  const memory = lastLayout ?? readMemory();
  const layout = newLayout(Math.random, memory);
  lastLayout = { mine: layoutSignature(layout.mine), enemy: layoutSignature(layout.enemy) };
  writeMemory(lastLayout);
  const practice = createPractice(layout, fakeShip(ship).name);

  const state = (): GameState => toState(practice, ship);

  /** Turno de los bots; devuelve lo que cayó en tu mar. */
  const answer = (): IncomingShot[] => {
    if (outcomeOf(practice)) return [];
    const cell = practice.mine[0]?.cell;
    return ghostTurn(practice, Math.random)
      .filter((shot) => shot.by === 'enemy')
      .map((shot) => ({
        x: shot.x,
        y: shot.y,
        result: shot.result,
        onYou: shot.x === cell?.x && shot.y === cell.y,
        ...(shot.damage !== undefined ? { damage: shot.damage } : {}),
        ...(shot.hp !== undefined ? { hp: shot.hp } : {}),
      }));
  };

  return {
    state,
    api: {
      shoot: async ({ damage, ...cell }) => {
        try {
          const shot = playerShoot(practice, cell, damage);
          const incoming = answer();
          return {
            type: 'shoot',
            incoming,
            cells: [
              {
                x: shot.x,
                y: shot.y,
                result: shot.result,
                ...(shot.damage !== undefined ? { damage: shot.damage } : {}),
                ...(shot.hp !== undefined ? { hp: shot.hp } : {}),
              },
            ],
            skipped: 0,
            sunk:
              shot.hp === 0 && shot.shipName
                ? [{ username: 'Ghost', shipName: shot.shipName, x: shot.x, y: shot.y }]
                : [],
            nextActionAt: Date.now(),
            battleOver: outcomeOf(practice),
            state: state(),
          };
        } catch (error) {
          return ruleError(error);
        }
      },
      spy: async (cell) => {
        try {
          const { area, found } = playerScan(practice, cell);
          const incoming = answer();
          return {
            type: 'spy',
            incoming,
            scanned: area.length,
            spotted: found.map((spot) => ({
              username: 'Ghost',
              shipName: practice.enemies.find((enemy) => enemy.cell.x === spot.x && enemy.cell.y === spot.y)?.name ?? 'Ghost',
              x: spot.x,
              y: spot.y,
              at: Date.now(),
            })),
            nextActionAt: Date.now(),
            state: state(),
          };
        } catch (error) {
          return ruleError(error);
        }
      },
      move: async (cell) => {
        try {
          const moved = playerMove(practice, cell);
          return { type: 'move', from: moved.from, to: moved.to, state: state() };
        } catch (error) {
          return ruleError(error);
        }
      },
    },
    summary: () => ({
      outcome: outcomeOf(practice),
      yourSinks: practice.shotsAtEnemy.filter((shot) => shot.by === 'you' && shot.hp === 0).length,
      teamSinks: practice.shotsAtEnemy.filter((shot) => shot.by === 'ally' && shot.hp === 0).length,
      enemySunk: practice.enemies.filter((enemy) => !enemy.alive).length,
      mineSunk: practice.mine.filter((ally) => !ally.alive).length,
    }),
  };
};
