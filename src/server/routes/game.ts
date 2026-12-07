// API del juego: estado, unirse, disparar, espiar y mover.
import { Hono, type Context } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { createAvatars } from '../core/avatars.ts';
import { liveCtx } from '../core/devvit.ts';
import { GameError, type GameErrorCode } from '../core/context.ts';
import { joinBattle, isSide } from '../core/join.ts';
import { getLeaderboard } from '../core/leaderboard.ts';
import { keys } from '../core/keys.ts';
import { move } from '../core/move.ts';
import { shoot } from '../core/shoot.ts';
import { liveReddit } from '../core/redditActions.ts';
import { updateShip } from '../core/ships.ts';
import { spy } from '../core/spy.ts';
import { getGameState } from '../core/state.ts';
import { isDamage } from '../../shared/rules.ts';
import type {
  ApiError,
  AvatarResponse,
  CellRequest,
  GameState,
  JoinResponse,
  LeaderboardResponse,
  MoveResponse,
  ShipResponse,
  ShootRequest,
  ShootResponse,
  SpyResponse,
  StateResponse,
} from '../../shared/protocol.ts';

export const game = new Hono();

const avatars = createAvatars(
  (username) => reddit.getSnoovatarUrl(username),
  () => Date.now(),
  (message) => console.log(message)
);

const STATUS: Record<GameErrorCode, 400 | 403 | 404 | 409 | 429> = {
  no_battle: 404,
  battle_closed: 409,
  not_joined: 403,
  already_joined: 409,
  ship_sunk: 409,
  not_sunk: 409,
  cooldown: 429,
  out_of_bounds: 400,
  already_shot: 409,
  already_moved: 409,
  cell_taken: 409,
  cell_shot: 409,
  banned: 403,
  invalid: 400,
};

const fail = (c: Context, error: unknown) => {
  if (error instanceof GameError) {
    const next = error.extra.nextActionAt;
    const body: ApiError = {
      status: 'error',
      code: error.code,
      message: error.message,
      ...(typeof next === 'number' ? { nextActionAt: next } : {}),
    };
    return c.json<ApiError>(body, STATUS[error.code]);
  }
  console.error('Error inesperado en la API del juego:', error);
  return c.json<ApiError>(
    { status: 'error', code: 'internal', message: 'Unexpected error' },
    500
  );
};

/** Día de la batalla del post actual; si no hay post, el de la batalla abierta. */
const resolveDay = async (): Promise<string | null> => {
  const { postId } = context;
  if (postId) {
    const day = await redis.get(keys.postDay(postId));
    if (day) return day;
  }
  return (await redis.get(keys.currentDay)) ?? null;
};

type Identity = { userId: string; username: string };

const identify = async (): Promise<Identity> => {
  const { userId } = context;
  const username = await reddit.getCurrentUsername();
  if (!userId || !username) {
    throw new GameError('not_joined', 'Inicia sesión en Reddit para jugar');
  }
  return { userId, username };
};

const readCell = async (c: Context): Promise<CellRequest> => {
  const body: unknown = await c.req.json().catch(() => null);
  if (typeof body === 'object' && body !== null && 'x' in body && 'y' in body) {
    const { x, y } = body;
    if (Number.isInteger(x) && Number.isInteger(y)) {
      return { x: Number(x), y: Number(y) };
    }
  }
  throw new GameError('invalid', 'Falta una casilla válida (x, y)');
};

/** Casilla y daño de un disparo: el daño es el número en que se paró el termómetro. */
const readShot = async (c: Context): Promise<ShootRequest> => {
  const body: unknown = await c.req.json().catch(() => null);
  if (typeof body === 'object' && body !== null && 'x' in body && 'y' in body && 'damage' in body) {
    const { x, y, damage } = body;
    if (Number.isInteger(x) && Number.isInteger(y) && isDamage(damage)) {
      return { x: Number(x), y: Number(y), damage };
    }
  }
  throw new GameError('invalid', 'Falta una casilla válida (x, y) y un daño de 1 a 5');
};

const requireDay = async (): Promise<string> => {
  const day = await resolveDay();
  if (!day) throw new GameError('no_battle', 'No hay batalla hoy');
  return day;
};

const freshState = async (day: string, userId: string): Promise<GameState> => {
  const state = await getGameState(liveCtx(), { day, userId });
  if (!state) throw new GameError('no_battle', 'No hay batalla hoy');
  return state;
};

game.get('/state', async (c) => {
  try {
    const day = await resolveDay();
    if (!day) return c.json<StateResponse>({ type: 'state', state: null });
    const state = await getGameState(liveCtx(), {
      day,
      userId: context.userId ?? null,
    });
    return c.json<StateResponse>({ type: 'state', state });
  } catch (error) {
    return fail(c, error);
  }
});

game.post('/join', async (c) => {
  try {
    const body: unknown = await c.req.json().catch(() => null);
    const side =
      typeof body === 'object' && body !== null && 'side' in body
        ? body.side
        : null;
    if (!isSide(side)) throw new GameError('invalid', 'Elige el bando A o B');

    const { userId, username } = await identify();
    const day = await requireDay();
    const result = await joinBattle(liveCtx(), { day, userId, username, side });
    if (!result.alreadyJoined) {
      // La etiqueta del bando junto al nombre es un extra: si falla, el juego sigue.
      const option = side === 'A' ? result.battle.optionA : result.battle.optionB;
      const flair = `${side === 'A' ? '▲' : '●'} ${option}`.slice(0, 64);
      liveReddit.setFlair(username, flair).catch((error: unknown) => {
        console.error('No se pudo poner el flair:', error);
      });
    }
    return c.json<JoinResponse>({
      type: 'join',
      alreadyJoined: result.alreadyJoined,
      state: await freshState(day, userId),
    });
  } catch (error) {
    return fail(c, error);
  }
});

game.post('/shoot', async (c) => {
  try {
    const { x, y, damage } = await readShot(c);
    const { userId } = await identify();
    const day = await requireDay();
    const result = await shoot(liveCtx(), { day, userId, cell: { x, y }, damage });
    return c.json<ShootResponse>({
      type: 'shoot',
      cells: result.cells.map((r) => ({
        x: r.cell.x,
        y: r.cell.y,
        result: r.result,
        ...(r.damage !== undefined ? { damage: r.damage } : {}),
        ...(r.hp !== undefined ? { hp: r.hp } : {}),
      })),
      skipped: result.skipped,
      sunk: result.sunk.map((s) => ({
        username: s.username,
        shipName: s.shipName,
        x: s.cell.x,
        y: s.cell.y,
      })),
      nextActionAt: result.nextActionAt,
      battleOver: result.totalVictory ? result.totalVictory.outcome : null,
      state: await freshState(day, userId),
    });
  } catch (error) {
    return fail(c, error);
  }
});

game.post('/spy', async (c) => {
  try {
    const cell = await readCell(c);
    const { userId } = await identify();
    const day = await requireDay();
    const result = await spy(liveCtx(), { day, userId, cell });
    return c.json<SpyResponse>({
      type: 'spy',
      scanned: result.scanned.length,
      spotted: result.spotted.map((s) => ({
        username: s.username,
        shipName: s.shipName,
        x: s.cell.x,
        y: s.cell.y,
        at: s.at,
      })),
      nextActionAt: result.nextActionAt,
      state: await freshState(day, userId),
    });
  } catch (error) {
    return fail(c, error);
  }
});

game.post('/move', async (c) => {
  try {
    const cell = await readCell(c);
    const { userId } = await identify();
    const day = await requireDay();
    const result = await move(liveCtx(), { day, userId, cell });
    return c.json<MoveResponse>({
      type: 'move',
      from: result.from,
      to: result.to,
      state: await freshState(day, userId),
    });
  } catch (error) {
    return fail(c, error);
  }
});

game.post('/ship', async (c) => {
  try {
    const { userId, username } = await identify();
    const day = await resolveDay();
    const ship = await updateShip(liveCtx(), {
      userId,
      username,
      day,
      update: await c.req.json().catch(() => null),
    });
    const state = day ? await getGameState(liveCtx(), { day, userId }) : null;
    return c.json<ShipResponse>({
      type: 'ship',
      ship: {
        name: ship.name,
        look: ship.look,
        xp: ship.xp,
        streak: ship.streak,
        played: ship.played,
        wins: ship.wins,
      },
      state,
    });
  } catch (error) {
    return fail(c, error);
  }
});

game.get('/leaderboard', async (c) => {
  try {
    const day = await requireDay();
    const board = await getLeaderboard(liveCtx(), { day, userId: context.userId ?? null });
    return c.json<LeaderboardResponse>({ type: 'leaderboard', board: await avatars.decorate(board) });
  } catch (error) {
    return fail(c, error);
  }
});

game.get('/avatar', async (c) => {
  try {
    const { username } = await identify();
    return c.json<AvatarResponse>({ type: 'avatar', url: await avatars.get(username) });
  } catch (error) {
    return fail(c, error);
  }
});
