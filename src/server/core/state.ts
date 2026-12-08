// Vista del juego para un jugador. Antitrampas: solo incluye resultados públicos
// (disparos, hundimientos, barcos avistados). Las posiciones de barcos enemigos a flote
// no salen nunca del servidor, y de tu propio bando solo ves tu barco.
import { isSpyReady, shotStock } from './actions.ts';
import {
  getBattle,
  getBonus,
  scoreFor,
  type BattleRecord,
} from './battle.ts';
import { getPlayerResult } from './close.ts';
import { endOfDay, type Ctx, nextSlotAt } from './context.ts';
import { getPlayer, type PlayerRecord } from './join.ts';
import { keys } from './keys.ts';
import { parseShot } from './shoot.ts';
import { getShip } from './ships.ts';
import { parseScan } from './spy.ts';
import type {
  AllyView,
  BattleView,
  GameState,
  MeView,
  ScannedView,
  ShotView,
  SpottedView,
} from '../../shared/protocol.ts';
import { nextStreak } from '../../shared/progression.ts';
import { hpLeft, MAX_HP, MAX_SHOTS } from '../../shared/rules.ts';
import { parseCellKey } from '../../shared/sea.ts';
import { otherSide, sunkFraction, type Side } from '../../shared/victory.ts';

const percent = (fraction: number): number =>
  Math.round(fraction * 1000) / 10;

const battleView = (battle: BattleRecord): BattleView => ({
  day: battle.day,
  question: battle.question,
  optionA: battle.optionA,
  optionB: battle.optionB,
  emojiA: battle.emojiA,
  emojiB: battle.emojiB,
  suggestedBy: battle.suggestedBy,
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

/** Vida de cada barco: daño recibido y hundidos del día. Se lee una vez por petición. */
type Health = { damage: Record<string, string>; sunk: Record<string, string> };

const readHealth = async (ctx: Ctx, day: string): Promise<Health> => {
  const [damage, sunk] = await Promise.all([
    ctx.store.hGetAll(keys.damage(day)),
    ctx.store.hGetAll(keys.sunk(day)),
  ]);
  return { damage, sunk };
};

const hpOfShip = (health: Health, userId: string): number =>
  userId in health.sunk ? 0 : hpLeft(Number(health.damage[userId] ?? 0));

const readShots = async (
  ctx: Ctx,
  day: string,
  sea: Side,
  health: Health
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
    if (shot.r === 'h' && shot.u) view.hp = hpOfShip(health, shot.u);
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

/** Aliados de tu bando: posiciones de tu propio mar, nunca las del enemigo. */
const readAllies = async (
  ctx: Ctx,
  day: string,
  side: Side,
  selfId: string,
  health: Health
): Promise<AllyView[]> => {
  const occupancy = await ctx.store.hGetAll(keys.occupancy(day, side));
  const out: AllyView[] = [];
  for (const [key, userId] of Object.entries(occupancy)) {
    const cell = parseCellKey(key);
    if (cell && userId !== selfId) {
      out.push({ ...cell, alive: !(userId in health.sunk), hp: hpOfShip(health, userId) });
    }
  }
  return out;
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
  player: PlayerRecord,
  health: Health
): Promise<MeView> => {
  const day = battle.day;
  const alive = !(player.userId in health.sunk);
  const [stock, spyReady, moved, spottedAt, bonus] = await Promise.all([
    shotStock(ctx, day, player),
    isSpyReady(ctx, day, player.userId),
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
    actionReady: battle.status === 'open' && (alive ? stock.stored > 0 : spyReady),
    nextActionAt: alive ? (stock.nextAt ?? ctx.now()) : nextSlotAt(ctx.now()),
    hp: hpOfShip(health, player.userId),
    maxHp: MAX_HP,
    shots: stock.stored,
    maxShots: MAX_SHOTS,
    damageDealt: player.damage,
    canMove: alive && (ctx.unlimited === true || moved === undefined) && battle.status === 'open',
    spottedAt: alive ? spottedAt : null,
    sinks: player.sinks,
    spySinks: player.spySinks,
    shotShape: mine.shot,
    spyShape: mine.spy,
    bonusRatio: mine.ratio,
  };
};

/** Post de la batalla abierta, para saltar a ella desde el post de un día anterior. */
const openPostId = async (ctx: Ctx, day: string): Promise<string | null> => {
  const current = await ctx.store.get(keys.currentDay);
  if (!current || current === day) return null;
  const today = await getBattle(ctx, current);
  return today?.status === 'open' && today.postId ? today.postId : null;
};

export const getGameState = async (
  ctx: Ctx,
  input: { day: string; userId: string | null }
): Promise<GameState | null> => {
  const { day, userId } = input;
  const battle = await getBattle(ctx, day);
  if (!battle) return null;

  const player = userId ? await getPlayer(ctx, day, userId) : null;
  const todayPostId = battle.status === 'closed' ? await openPostId(ctx, day) : null;
  const base = {
    now: ctx.now(),
    battle: battleView(battle),
    ...(todayPostId ? { todayPostId } : {}),
  };

  if (!player || !userId) {
    return { ...base, me: null, ship: null, enemy: null, mine: null, result: null };
  }

  const target = otherSide(player.side);
  const health = await readHealth(ctx, day);
  const [me, ship, enemyShots, scans, myShots, allies, result] = await Promise.all([
    meView(ctx, battle, player, health),
    getShip(ctx, userId),
    readShots(ctx, day, target, health),
    readScans(ctx, day, target),
    readShots(ctx, day, player.side, health),
    readAllies(ctx, day, player.side, userId, health),
    getPlayerResult(ctx, day, userId),
  ]);

  return {
    ...base,
    me,
    ship: ship
      ? {
          name: ship.name,
          look: ship.look,
          xp: ship.xp,
          streak: ship.streak,
          // Racha que llevarás al cerrar hoy: jugar hoy ya la mantiene (o la empieza).
          streakToday: nextStreak(ship.lastDay || null, day, ship.streak),
          played: ship.played,
          wins: ship.wins,
        }
      : null,
    enemy: { shots: enemyShots, spotted: scans.spotted, scanned: scans.scanned },
    mine: { shots: myShots, allies },
    result,
  };
};
