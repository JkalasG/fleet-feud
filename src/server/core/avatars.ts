// Snoovatares: el avatar de Reddit de cada capitán. Es un extra visual, así que cualquier fallo se queda en "sin avatar".
import type { Leaderboard, LeaderRow } from '../../shared/protocol.ts';
import { GHOST_NAME } from './ghosts.ts';

/** Busca la URL del snoovatar de un usuario; devuelve undefined si no tiene. */
export type AvatarLookup = (username: string) => Promise<string | undefined>;

export type Avatars = {
  /** URL del snoovatar, o null si el usuario no tiene, es un fantasma o la consulta falla. */
  get: (username: string) => Promise<string | null>;
  /** Copia del ranking con el avatar de cada fila que lo tenga. */
  decorate: (board: Leaderboard) => Promise<Leaderboard>;
};

/** Un avatar cambia muy poco: se recuerda una hora y los fallos 5 minutos para no insistir. */
const FOUND_MS = 60 * 60_000;
const MISSING_MS = 5 * 60_000;
const MAX_ENTRIES = 500;

export const createAvatars = (
  lookup: AvatarLookup,
  now: () => number,
  log: (message: string) => void = () => undefined
): Avatars => {
  const cached = new Map<string, { url: string | null; until: number }>();
  const pending = new Map<string, Promise<string | null>>();

  const fetchOne = async (username: string): Promise<string | null> => {
    // Sin avatar o con la consulta fallida el resultado es el mismo: null. El registro dice cuál de los dos fue.
    const url = await lookup(username).then(
      (found) => {
        log(found ? `Snoovatar de u/${username}: ${found}` : `Snoovatar de u/${username}: Reddit no devuelve ninguno`);
        return found ?? null;
      },
      (error: unknown) => {
        log(`Snoovatar de u/${username}: la consulta falló (${error instanceof Error ? error.message : String(error)})`);
        return null;
      }
    );
    if (cached.size >= MAX_ENTRIES) cached.clear();
    cached.set(username, { url, until: now() + (url ? FOUND_MS : MISSING_MS) });
    return url;
  };

  const get = async (username: string): Promise<string | null> => {
    if (GHOST_NAME.test(username)) return null;
    const hit = cached.get(username);
    if (hit && hit.until > now()) return hit.url;
    // Si ya hay una consulta en marcha para este usuario, se reutiliza.
    const running = pending.get(username);
    if (running) return running;
    const started = fetchOne(username).finally(() => pending.delete(username));
    pending.set(username, started);
    return started;
  };

  const decorate = async (board: Leaderboard): Promise<Leaderboard> => {
    const names = new Set<string>();
    for (const tab of [board.gunners, board.spies, board.survivors]) {
      for (const row of tab.rows) names.add(row.username);
    }
    const urls = new Map<string, string | null>();
    await Promise.all([...names].map(async (name) => urls.set(name, await get(name))));
    const withAvatar = (row: LeaderRow): LeaderRow => {
      const avatar = urls.get(row.username);
      return avatar ? { ...row, avatar } : row;
    };
    const tab = (value: Leaderboard['gunners']): Leaderboard['gunners'] => ({
      ...value,
      rows: value.rows.map(withAvatar),
    });
    return { ...board, gunners: tab(board.gunners), spies: tab(board.spies), survivors: tab(board.survivors) };
  };

  return { get, decorate };
};
