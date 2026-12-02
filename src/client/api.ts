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
