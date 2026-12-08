// Contrato entre cliente y servidor: lo que el servidor envía y lo que el cliente puede pedir.
// Solo tipos, así que lo pueden importar ambos lados.
import type { Cell, ShapeName } from './sea';
import type { ShipLook } from './ship';
import type { Outcome, Side } from './victory';

export type BattleView = {
  day: string;
  question: string;
  optionA: string;
  optionB: string;
  emojiA: string;
  emojiB: string;
  /** Quién propuso la pregunta (vacío si es de la lista). */
  suggestedBy: string;
  status: 'open' | 'closed';
  /** Momento (ms) en que termina la batalla. */
  endsAt: number;
  countA: number;
  countB: number;
  sizeA: number;
  sizeB: number;
  /** % de la flota rival hundido por cada bando (0–100). */
  percentA: number;
  percentB: number;
  winner: Outcome | '';
};

export type ShotView = Cell & {
  result: 'water' | 'hit';
  by: string;
  at: number;
  /** Solo en impactos. */
  ship?: { username: string; name: string };
  /** Solo en impactos: vida que le queda al barco tocado (0 si está hundido). */
  hp?: number;
};

export type SpottedView = Cell & {
  at: number;
  ship: { username: string; name: string };
};

export type ScannedView = Cell & { at: number };

/** Un aliado de tu mismo bando (su posición no es secreta para tu equipo). */
export type AllyView = Cell & { alive: boolean; hp: number };

export type MeView = {
  side: Side;
  username: string;
  shipName: string;
  cell: Cell;
  alive: boolean;
  /** Disparo (si estás a flote) o escaneo (si estás hundido) disponible ahora. */
  actionReady: boolean;
  /** Cuándo llega el próximo disparo (a flote) o escaneo (hundido). */
  nextActionAt: number;
  /** Vida del barco y su máximo. */
  hp: number;
  maxHp: number;
  /** Disparos guardados y su máximo. */
  shots: number;
  maxShots: number;
  /** Puntos de daño que has causado hoy. */
  damageDealt: number;
  canMove: boolean;
  /** Aviso "¡Te han localizado!": cuándo te revelaron, o null. */
  spottedAt: number | null;
  sinks: number;
  spySinks: number;
  /** Área de cada disparo y de cada revelación según el bonus vigente. */
  shotShape: ShapeName;
  spyShape: ShapeName;
  bonusRatio: number;
};

export type ShipView = {
  name: string;
  look: ShipLook;
  xp: number;
  streak: number;
  /** Racha de días que tendrás al cerrar la batalla de hoy (solo en el estado del juego). */
  streakToday?: number;
  played: number;
  wins: number;
};

export type PlayerResult = {
  side: Side;
  won: boolean;
  sinks: number;
  spySinks: number;
  survived: boolean;
  xp: number;
  streak: number;
  totalXp: number;
  level: number;
  rank: string;
  leveledUp: boolean;
};

export type GameState = {
  now: number;
  battle: BattleView;
  me: MeView | null;
  ship: ShipView | null;
  /** Mar enemigo: lo que tu equipo ha disparado y revelado. */
  enemy: {
    shots: ShotView[];
    spotted: SpottedView[];
    scanned: ScannedView[];
  } | null;
  /** Tu mar: los disparos que has recibido. */
  mine: { shots: ShotView[]; allies: AllyView[] } | null;
  result: PlayerResult | null;
  /** Si esta batalla ya cerró, el post de la que está abierta hoy. */
  todayPostId?: string;
};

export type LeaderRow = {
  rank: number;
  username: string;
  shipName: string;
  side: Side;
  score: number;
  /** Snoovatar del capitán, si tiene. */
  avatar?: string;
};

export type LeaderTab = {
  rows: LeaderRow[];
  total: number;
  /** Tu posición, aunque no estés en el top 10; null si no apareces. */
  me: { rank: number; score: number } | null;
};

export type Leaderboard = {
  day: string;
  gunners: LeaderTab;
  spies: LeaderTab;
  survivors: LeaderTab;
};

// ---- Peticiones ----

export type JoinRequest = { side: Side };
export type ShipRequest = { name: string; look: ShipLook };
export type CellRequest = { x: number; y: number };
/** Un disparo lleva el daño que marcó el termómetro (de 1 a 5). */
export type ShootRequest = CellRequest & { damage: number };

// ---- Respuestas ----

export type ApiError = {
  status: 'error';
  code: string;
  message: string;
  /** Si el error es de tiempo, cuándo se recarga la acción. */
  nextActionAt?: number;
};

/** Disparo enemigo sobre tu mar tras tu jugada, para animarlo (solo en el modo rápido). */
export type IncomingShot = Cell & { result: 'water' | 'hit'; damage?: number; hp?: number; onYou: boolean };

export type StateResponse = { type: 'state'; state: GameState | null };
export type JoinResponse = { type: 'join'; alreadyJoined: boolean; state: GameState };

export type ShootResponse = {
  type: 'shoot';
  cells: { x: number; y: number; result: 'water' | 'hit'; damage?: number; hp?: number }[];
  skipped: number;
  /** Barcos hundidos con este disparo, para el anuncio "Hundiste el HMS Pepinillo de u/...". */
  sunk: { username: string; shipName: string; x: number; y: number }[];
  nextActionAt: number;
  /** Si este disparo ganó la batalla, el ganador. */
  battleOver: Outcome | null;
  state: GameState;
  incoming?: IncomingShot[];
};

export type SpyResponse = {
  type: 'spy';
  incoming?: IncomingShot[];
  scanned: number;
  spotted: { username: string; shipName: string; x: number; y: number; at: number }[];
  nextActionAt: number;
  state: GameState;
};

export type ShipResponse = { type: 'ship'; ship: ShipView; state: GameState | null };

export type LeaderboardResponse = { type: 'leaderboard'; board: Leaderboard };

/** Snoovatar del jugador actual; null si no tiene. */
export type AvatarResponse = { type: 'avatar'; url: string | null };

export type MoveResponse = {
  type: 'move';
  from: Cell;
  to: Cell;
  state: GameState;
};
