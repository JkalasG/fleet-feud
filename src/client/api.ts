// Llamadas del cliente al servidor del juego. Todo pasa por aquí para tratar los errores en un solo sitio.
import type {
  ApiError,
  CellRequest,
  JoinRequest,
  JoinResponse,
  LeaderboardResponse,
  MoveResponse,
  ShipRequest,
  ShipResponse,
  ShootResponse,
  SpyResponse,
  StateResponse,
} from '../shared/protocol.ts';

export class ClientError extends Error {
  code: string;
  nextActionAt: number | undefined;

  constructor(error: ApiError) {
    super(error.message);
    this.code = error.code;
    this.nextActionAt = error.nextActionAt;
  }
}

const MESSAGES: Record<string, string> = {
  no_battle: 'No battle today yet. Check back soon.',
  battle_closed: 'This battle is over.',
  not_joined: 'Pick a side first.',
  already_joined: 'You already picked a side today.',
  ship_sunk: 'Your ship was sunk.',
  not_sunk: 'Only sunk ships can spy.',
  cooldown: "Your next action isn't ready yet.",
  out_of_bounds: "That square isn't in the sea.",
  already_shot: 'That square was already hit. Pick another.',
  already_moved: 'You already moved today.',
  cell_taken: "That square isn't free.",
  cell_shot: 'That square was already hit.',
  banned: "You can't play in this community right now.",
};

/** Texto en inglés para mostrar al jugador a partir de un error de la API. */
export const errorText = (error: unknown): string => {
  if (error instanceof ClientError) {
    // Los errores de validación del servidor ("invalid") ya llevan un mensaje útil del filtro de nombres.
    if (error.code === 'invalid') {
      return /[a-z]/i.test(error.message) && !/[áéíóúñ]/i.test(error.message) ? error.message : 'Invalid request.';
    }
    return MESSAGES[error.code] ?? 'Something went wrong.';
  }
  return 'Connection lost. Retrying…';
};

const call = async <T>(path: string, body?: object): Promise<T> => {
  const response = await fetch(`/api/game${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new ClientError(data);
  }
  return data;
};

export const getState = () => call<StateResponse>('/state');
export const join = (request: JoinRequest) => call<JoinResponse>('/join', request);
export const shoot = (request: CellRequest) => call<ShootResponse>('/shoot', request);
export const spy = (request: CellRequest) => call<SpyResponse>('/spy', request);
export const move = (request: CellRequest) => call<MoveResponse>('/move', request);
export const saveShip = (request: ShipRequest) => call<ShipResponse>('/ship', request);
export const getLeaderboard = () => call<LeaderboardResponse>('/leaderboard');
