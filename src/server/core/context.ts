// Dependencias inyectables (almacén, reloj y azar) para poder probar las reglas sin Redis.
import type { Store } from './store.ts';

export type Ctx = {
  store: Store;
  now: () => number;
  random: () => number;
  /** Modo pruebas: sin espera entre disparos ni espionajes. */
  unlimited?: boolean;
  /** Modo pruebas: barcos fantasma por bando al crear la batalla (0 o ausente = ninguno). */
  ghosts?: number;
};

export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

/** Día de batalla 'YYYY-MM-DD' en UTC (el reinicio diario es a las 00:00 UTC). */
export const dayOf = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 10);

/** Franja horaria absoluta; todos recargan acciones a la vez en punto. */
export const hourSlot = (ms: number): number => Math.floor(ms / HOUR_MS);

/** Momento (ms) en que empieza la siguiente franja horaria. */
export const nextSlotAt = (ms: number): number => (hourSlot(ms) + 1) * HOUR_MS;

/** Final de un día de batalla (00:00 UTC del siguiente). */
export const endOfDay = (day: string): number =>
  Date.parse(`${day}T00:00:00Z`) + DAY_MS;

export class GameError extends Error {
  readonly code: GameErrorCode;
  readonly extra: Record<string, unknown>;

  constructor(
    code: GameErrorCode,
    message: string,
    extra: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'GameError';
    this.code = code;
    this.extra = extra;
  }
}

export type GameErrorCode =
  | 'no_battle'
  | 'battle_closed'
  | 'not_joined'
  | 'already_joined'
  | 'ship_sunk'
  | 'not_sunk'
  | 'cooldown'
  | 'out_of_bounds'
  | 'already_shot'
  | 'already_moved'
  | 'cell_taken'
  | 'cell_shot'
  | 'banned'
  | 'invalid';
