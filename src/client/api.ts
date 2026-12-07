import { tr } from './i18n.ts';
// Llamadas del cliente al servidor del juego. Todo pasa por aquí para tratar los errores en un solo sitio.
import type {
  ApiError,
  AvatarResponse,
  CellRequest,
  JoinRequest,
  JoinResponse,
  LeaderboardResponse,
  MoveResponse,
  ShipRequest,
  ShipResponse,
  ShootRequest,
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

const MESSAGES: Record<string, readonly [string, string]> = {
  no_battle: ['No battle today yet. Check back soon.', 'Todavía no hay batalla hoy. Vuelve pronto.'],
  battle_closed: ['This battle is over.', 'Esta batalla ha terminado.'],
  not_joined: ['Pick a side first.', 'Elige un bando primero.'],
  already_joined: ['You already picked a side today.', 'Ya elegiste bando hoy.'],
  ship_sunk: ['Your ship was sunk.', 'Tu barco está hundido.'],
  not_sunk: ['Only sunk ships can spy.', 'Solo los barcos hundidos pueden espiar.'],
  cooldown: ['You have no shots left. One recharges every 20 minutes.', 'No te quedan disparos. Se carga uno cada 20 minutos.'],
  out_of_bounds: ["That square isn't in the sea.", 'Esa casilla no está en el mar.'],
  already_shot: ['That square was already hit. Pick another.', 'Esa casilla ya fue disparada. Elige otra.'],
  already_moved: ['You already moved today.', 'Ya te moviste hoy.'],
  cell_taken: ["That square isn't free.", 'Esa casilla no está libre.'],
  cell_shot: ['That square was already hit.', 'Esa casilla ya fue disparada.'],
  banned: ["You can't play in this community right now.", 'Ahora no puedes jugar en esta comunidad.'],
};

/** Texto en el idioma del jugador a partir de un error de la API. */
export const errorText = (error: unknown): string => {
  if (error instanceof ClientError) {
    // Los errores de validación del servidor ("invalid") ya llevan un mensaje útil del filtro de nombres.
    if (error.code === 'invalid') {
      return /[a-z]/i.test(error.message) && !/[áéíóúñ]/i.test(error.message)
        ? error.message
        : tr('Invalid request.', 'Solicitud no válida.');
    }
    const known = MESSAGES[error.code];
    return known ? tr(known[0], known[1]) : tr('Something went wrong.', 'Algo salió mal.');
  }
  return tr('Connection lost. Retrying…', 'Conexión perdida. Reintentando…');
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
export const shoot = (request: ShootRequest) => call<ShootResponse>('/shoot', request);
export const spy = (request: CellRequest) => call<SpyResponse>('/spy', request);
export const move = (request: CellRequest) => call<MoveResponse>('/move', request);
export const saveShip = (request: ShipRequest) => call<ShipResponse>('/ship', request);
export const getLeaderboard = () => call<LeaderboardResponse>('/leaderboard');
export const getAvatar = () => call<AvatarResponse>('/avatar');
