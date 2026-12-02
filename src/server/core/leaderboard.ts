// Ranking del día: artilleros (hundimientos), espías (revelaciones que acabaron en hundimiento)
// y supervivientes. Solo datos públicos: nombre, barco, bando y puntuación.
import { getBattle } from './battle.ts';
import { GameError, type Ctx } from './context.ts';
import { getPlayer, isSide } from './join.ts';
import { keys } from './keys.ts';
import type { Leaderboard, LeaderRow, LeaderTab } from '../../shared/protocol.ts';

const TOP = 10;

const rowFor = async (
  ctx: Ctx,
  day: string,
  userId: string,
  rank: number,
  score: number
): Promise<LeaderRow | null> => {
  const player = await getPlayer(ctx, day, userId);
  if (!player) return null;
  return {
    rank,
    username: player.username,
    shipName: player.shipName,
    side: player.side,
    score,
  };
};

/** Tablas por puntuación: top 10 y la posición de quien consulta, aunque no esté en el top. */
const scored = async (
  ctx: Ctx,
  day: string,
  name: 'gunners' | 'spies',
  userId: string | null
): Promise<LeaderTab> => {
  const all = await ctx.store.zRange(keys.board(day, name), 0, -1, {
    reverse: true,
    by: 'rank',
  });
  const rows: LeaderRow[] = [];
  for (const [index, entry] of all.slice(0, TOP).entries()) {
    const row = await rowFor(ctx, day, entry.member, index + 1, entry.score);
    if (row) rows.push(row);
  }
  const position = userId ? all.findIndex((entry) => entry.member === userId) : -1;
  const mine = position >= 0 ? all[position] : undefined;
  return {
    rows,
    total: all.length,
    me: mine ? { rank: position + 1, score: mine.score } : null,
  };
};

/** Supervivientes: al cerrar sale del ranking guardado; durante el día, de los barcos a flote. */
const survivors = async (
  ctx: Ctx,
  day: string,
  closed: boolean,
  userId: string | null
): Promise<LeaderTab> => {
  const sunk = await ctx.store.hGetAll(keys.sunk(day));
  let ids: string[];
  if (closed) {
    const stored = await ctx.store.zRange(keys.board(day, 'survivors'), 0, -1, { by: 'rank' });
    ids = stored.map((entry) => entry.member);
  } else {
    const players = await ctx.store.hGetAll(keys.players(day));
    ids = Object.entries(players)
      .filter(([id, side]) => isSide(side) && sunk[id] === undefined)
      .map(([id]) => id);
  }
  const rows: LeaderRow[] = [];
  for (const id of ids.slice(0, TOP)) {
    const row = await rowFor(ctx, day, id, rows.length + 1, 1);
    if (row) rows.push(row);
  }
  const position = userId ? ids.indexOf(userId) : -1;
  return {
    rows,
    total: ids.length,
    me: position >= 0 ? { rank: position + 1, score: 1 } : null,
  };
};

export const getLeaderboard = async (
  ctx: Ctx,
  input: { day: string; userId: string | null }
): Promise<Leaderboard> => {
  const { day, userId } = input;
  const battle = await getBattle(ctx, day);
  if (!battle) throw new GameError('no_battle', 'No hay batalla hoy');
  const [gunners, spies, alive] = await Promise.all([
    scored(ctx, day, 'gunners', userId),
    scored(ctx, day, 'spies', userId),
    survivors(ctx, day, battle.status === 'closed', userId),
  ]);
  return { day, gunners, spies, survivors: alive };
};
