// Vista del juego para un jugador. Antitrampas: solo incluye resultados públicos
// (disparos, hundimientos, barcos avistados). Las posiciones de barcos enemigos a flote
// no salen nunca del servidor, y de tu propio bando solo ves tu barco.
import { isActionReady, isSunk } from './actions.ts';
import {
  getBattle,
  getBonus,
  scoreFor,
  type BattleRecord,
} from './battle.ts';
import { getPlayerResult, type PlayerResult } from './close.ts';
import { endOfDay, type Ctx, nextSlotAt } from './context.ts';
import { getPlayer, type PlayerRecord } from './join.ts';
import { keys } from './keys.ts';
import { parseShot } from './shoot.ts';
import { getShip, type ShipRecord } from './ships.ts';
import { parseScan } from './spy.ts';
import type { ShapeName } from '../../shared/sea.ts';
import { parseCellKey, type Cell } from '../../shared/sea.ts';
import { otherSide, sunkFraction, type Outcome, type Side } from '../../shared/victory.ts';

export type BattleView = {
  day: string;
  question: string;
  optionA: string;
  optionB: string;
  emojiA: string;
  emojiB: string;
  status: 'open' | 'closed';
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
};

export type SpottedView = Cell & {
  at: number;
  ship: { username: string; name: string };
};

export type ScannedView = Cell & { at: number };

export type MeView = {
  side: Side;
  username: string;
  shipName: string;
  cell: Cell;
  alive: boolean;
  /** Disparo (si estás a flote) o revelación (si estás hundido) disponible esta hora. */
  actionReady: boolean;
  nextActionAt: number;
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

export type GameState = {
  now: number;
  battle: BattleView;
  me: MeView | null;
  ship: ShipRecord | null;
  /** Mar enemigo: lo que tu equipo ha disparado y revelado. */
  enemy: { shots: ShotView[]; spotted: SpottedView[]; scanned: ScannedView[] } | null;
  /** Tu mar: los disparos que has recibido. */
  mine: { shots: ShotView[] } | null;
  result: PlayerResult | null;
};

const percent = (fraction: number): number =>
  Math.round(fraction * 1000) / 10;

const battleView = (battle: BattleRecord): BattleView => ({
  day: battle.day,
  question: battle.question,
  optionA: battle.optionA,
  optionB: battle.optionB,
  emojiA: battle.emojiA,
  emojiB: battle.emojiB,
  status: battle.status,
  endsAt: endOfDay(battle.day),
  countA: battle.countA,
  countB: battle.countB,
  sizeA: battle.sizeA,
  sizeB: battle.sizeB,
  percentA: percent(sunkFraction(scoreFor(battle, 'A'))),
  percentB: percent(sunkFraction(scoreFor(battle, 'B'))),
  winner: battle.winner,
});

const readShots = async (
  ctx: Ctx,
  day: string,
  sea: Side
): Promise<ShotView[]> => {
  const raw = await ctx.store.hGetAll(keys.shots(day, sea));
  const out: ShotView[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const cell = parseCellKey(key);
    const shot = parseShot(value);
    if (!cell || !shot) continue;
    const view: ShotView = {
      ...cell,
      result: shot.r === 'h' ? 'hit' : 'water',
      by: shot.byName,
      at: shot.at,
    };
    if (shot.r === 'h' && shot.un) {
      view.ship = { username: shot.un, name: shot.n ?? '' };
    }
    out.push(view);
  }
  return out;
};

/** Revelaciones del mar enemigo. Solo se muestran barcos que seguían a flote al revelar. */
const readScans = async (
  ctx: Ctx,
  day: string,
  sea: Side
): Promise<{ spotted: SpottedView[]; scanned: ScannedView[] }> => {
  const raw = await ctx.store.hGetAll(keys.scans(day, sea));
  const spotted: SpottedView[] = [];
  const scanned: ScannedView[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const cell = parseCellKey(key);
    const scan = parseScan(value);
    if (!cell || !scan) continue;
    if (scan.u === '') {
      scanned.push({ ...cell, at: scan.at });
      continue;
    }
    const victim = await getPlayer(ctx, day, scan.u);
    if (victim) {
      spotted.push({
        ...cell,
        at: scan.at,
        ship: { username: victim.username, name: victim.shipName },
      });
    }
  }
  return { spotted, scanned };
};

const readSpottedAt = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<number | null> => {
  const raw = await ctx.store.hGet(keys.spotted(day), userId);
  if (!raw) return null;
  try {
    const parsed: { at: number } = JSON.parse(raw);
    return typeof parsed.at === 'number' ? parsed.at : null;
  } catch {
    return null;
  }
};

const meView = async (
  ctx: Ctx,
  battle: BattleRecord,
  player: PlayerRecord
): Promise<MeView> => {
  const day = battle.day;
  const alive = !(await isSunk(ctx, day, player.userId));
  const [ready, moved, spottedAt, bonus] = await Promise.all([
    isActionReady(ctx, day, player.userId, alive ? 'shot' : 'spy'),
    ctx.store.hGet(keys.moved(day), player.userId),
    readSpottedAt(ctx, day, player.userId),
    getBonus(ctx, battle),
  ]);
  const mine = player.side === 'A' ? bonus.A : bonus.B;
  return {
    side: player.side,
    username: player.username,
    shipName: player.shipName,
    cell: { x: player.x, y: player.y },
    alive,
    actionReady: ready && battle.status === 'open',
    nextActionAt: nextSlotAt(ctx.now()),
    canMove: alive && moved === undefined && battle.status === 'open',
    spottedAt: alive ? spottedAt : null,
    sinks: player.sinks,
    spySinks: player.spySinks,
    shotShape: mine.shot,
    spyShape: mine.spy,
    bonusRatio: mine.ratio,
  };
};

export const getGameState = async (
  ctx: Ctx,
  input: { day: string; userId: string | null }
): Promise<GameState | null> => {
  const { day, userId } = input;
  const battle = await getBattle(ctx, day);
  if (!battle) return null;

  const player = userId ? await getPlayer(ctx, day, userId) : null;
  const base = {
    now: ctx.now(),
    battle: battleView(battle),
  };

  if (!player || !userId) {
    return { ...base, me: null, ship: null, enemy: null, mine: null, result: null };
  }

  const target = otherSide(player.side);
  const [me, ship, enemyShots, scans, myShots, result] = await Promise.all([
    meView(ctx, battle, player),
    getShip(ctx, userId),
    readShots(ctx, day, target),
    readScans(ctx, day, target),
    readShots(ctx, day, player.side),
    getPlayerResult(ctx, day, userId),
  ]);

  return {
    ...base,
    me,
    ship,
    enemy: { shots: enemyShots, spotted: scans.spotted, scanned: scans.scanned },
    mine: { shots: myShots },
    result,
  };
};
