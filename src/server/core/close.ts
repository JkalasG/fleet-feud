// Cierre de la batalla: ganador, XP, rachas, rankings y texto del comentario resumen.
import { GameError, type Ctx } from './context.ts';
import { getBattle, scoreFor, type BattleRecord } from './battle.ts';
import { getPlayer, isSide } from './join.ts';
import { keys } from './keys.ts';
import { getShip } from './ships.ts';
import { nextStreak, rankForXp, xpForDay } from '../../shared/progression.ts';
import {
  decideOutcome,
  sunkFraction,
  type Outcome,
  type Side,
} from '../../shared/victory.ts';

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

export type BoardEntry = { userId: string; username: string; score: number };

export type BattleSummary = {
  day: string;
  outcome: Outcome;
  question: string;
  optionA: string;
  optionB: string;
  emojiA: string;
  emojiB: string;
  countA: number;
  countB: number;
  /** % de la flota rival hundido por cada bando, de 0 a 100 con un decimal. */
  percentA: number;
  percentB: number;
  topGunners: BoardEntry[];
  topSpies: BoardEntry[];
  /** Jugadores del bando ganador cuyo barco siguió a flote. */
  survivors: number;
};

const percent = (fraction: number): number =>
  Math.round(fraction * 1000) / 10;

const readBoard = async (
  ctx: Ctx,
  day: string,
  name: 'gunners' | 'spies' | 'survivors',
  limit: number
): Promise<BoardEntry[]> => {
  const rows = await ctx.store.zRange(keys.board(day, name), 0, limit - 1, {
    reverse: true,
    by: 'rank',
  });
  const out: BoardEntry[] = [];
  for (const row of rows) {
    const player = await getPlayer(ctx, day, row.member);
    out.push({
      userId: row.member,
      username: player?.username ?? row.member,
      score: row.score,
    });
  }
  return out;
};

export const buildSummary = async (
  ctx: Ctx,
  battle: BattleRecord
): Promise<BattleSummary> => {
  const outcome: Outcome = battle.winner === '' ? 'none' : battle.winner;
  const survivorRows = await ctx.store.zRange(
    keys.board(battle.day, 'survivors'),
    0,
    -1,
    { by: 'rank' }
  );
  return {
    day: battle.day,
    outcome,
    question: battle.question,
    optionA: battle.optionA,
    optionB: battle.optionB,
    emojiA: battle.emojiA,
    emojiB: battle.emojiB,
    countA: battle.countA,
    countB: battle.countB,
    percentA: percent(sunkFraction(scoreFor(battle, 'A'))),
    percentB: percent(sunkFraction(scoreFor(battle, 'B'))),
    topGunners: await readBoard(ctx, battle.day, 'gunners', 5),
    topSpies: await readBoard(ctx, battle.day, 'spies', 5),
    survivors: survivorRows.length,
  };
};

const parseResult = (raw: string | undefined): PlayerResult | null => {
  if (!raw) return null;
  try {
    const parsed: PlayerResult = JSON.parse(raw);
    return parsed;
  } catch {
    return null;
  }
};

export const getPlayerResult = async (
  ctx: Ctx,
  day: string,
  userId: string
): Promise<PlayerResult | null> =>
  parseResult(await ctx.store.get(keys.result(day, userId)));

/**
 * Cierra la batalla y reparte XP. Es idempotente: solo la primera llamada reparte; las
 * siguientes devuelven el mismo resumen sin tocar nada.
 */
export const finalizeBattle = async (
  ctx: Ctx,
  day: string
): Promise<BattleSummary> => {
  const battle = await getBattle(ctx, day);
  if (!battle) throw new GameError('no_battle', 'No hay batalla para cerrar');

  const claimed = await ctx.store.hSetNX(keys.battle(day), 'finalized', '1');
  if (claimed === 0) return buildSummary(ctx, battle);

  const outcome = decideOutcome(scoreFor(battle, 'A'), scoreFor(battle, 'B'));
  await ctx.store.hSet(keys.battle(day), { status: 'closed', winner: outcome });

  const players = await ctx.store.hGetAll(keys.players(day));
  const sunk = await ctx.store.hGetAll(keys.sunk(day));

  for (const [userId, side] of Object.entries(players)) {
    if (!isSide(side)) continue;
    const player = await getPlayer(ctx, day, userId);
    const ship = await getShip(ctx, userId);
    if (!player || !ship) continue;

    const survived = sunk[userId] === undefined;
    const won = outcome === side;
    const streak = nextStreak(ship.lastDay || null, day, ship.streak);
    const xp = xpForDay({
      sinks: player.sinks,
      spySinks: player.spySinks,
      survived,
      won,
      streakDays: streak,
    });

    const before = rankForXp(ship.xp);
    const totalXp = ship.xp + xp;
    const after = rankForXp(totalXp);

    await ctx.store.hSet(keys.ship(userId), {
      xp: String(totalXp),
      streak: String(streak),
      lastDay: day,
      played: String(ship.played + 1),
      wins: String(ship.wins + (won ? 1 : 0)),
    });

    if (survived && won) {
      await ctx.store.zIncrBy(keys.board(day, 'survivors'), userId, 1);
    }

    const result: PlayerResult = {
      side,
      won,
      sinks: player.sinks,
      spySinks: player.spySinks,
      survived,
      xp,
      streak,
      totalXp,
      level: after.level,
      rank: after.name,
      leveledUp: after.level > before.level,
    };
    await ctx.store.set(keys.result(day, userId), JSON.stringify(result));
  }

  const closed = (await getBattle(ctx, day)) ?? battle;
  return buildSummary(ctx, closed);
};

/** Texto del comentario automático que publica la app al cerrar la batalla. */
export const finalComment = (summary: BattleSummary): string => {
  const teamA = `${summary.emojiA} Team ${summary.optionA}`.trim();
  const teamB = `${summary.emojiB} Team ${summary.optionB}`.trim();
  const score = `${teamA} ${summary.percentA}% vs ${teamB} ${summary.percentB}%`;

  let verdict: string;
  if (summary.outcome === 'A') verdict = `${summary.optionA} wins!`;
  else if (summary.outcome === 'B') verdict = `${summary.optionB} wins!`;
  else if (summary.outcome === 'draw') verdict = "It's a draw!";
  else verdict = 'Not enough players on both sides for a battle.';

  const admiral = summary.topGunners[0];
  const admiralText =
    admiral && admiral.score > 0
      ? ` Admiral of the day: u/${admiral.username} (${admiral.score} ${
          admiral.score === 1 ? 'sinking' : 'sinkings'
        }).`
      : '';

  return `⚓ Final: ${score}. ${verdict}${admiralText}`;
};
