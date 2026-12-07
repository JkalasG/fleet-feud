// Batalla del día: crear, leer, puntuación y bonus de bando pequeño.
import type { Ctx } from './context.ts';
import { hourSlot } from './context.ts';
import { keys } from './keys.ts';
import { bonusForSide, type SideBonus } from '../../shared/bonus.ts';
import type { Poll } from '../../shared/polls.ts';
import { MIN_SEA_SIZE } from '../../shared/sea.ts';
import { otherSide, type Outcome, type Side, type SideScore } from '../../shared/victory.ts';

export type BattleStatus = 'open' | 'closed';

export type BattleRecord = {
  day: string;
  pollId: string;
  question: string;
  optionA: string;
  optionB: string;
  emojiA: string;
  emojiB: string;
  /** Usuario que propuso la pregunta, o vacío si es de la lista. */
  suggestedBy: string;
  status: BattleStatus;
  postId: string;
  /** Jugadores (barcos) de cada bando. */
  countA: number;
  countB: number;
  /** Lado del mar cuadrado de cada bando. */
  sizeA: number;
  sizeB: number;
  /** Barcos hundidos de cada bando (los hunde el bando contrario). */
  sunkA: number;
  sunkB: number;
  /** Momento del último barco hundido de cada bando, 0 si ninguno. */
  lastSinkA: number;
  lastSinkB: number;
  /** Resultado final; vacío mientras la batalla está abierta. */
  winner: Outcome | '';
};

const num = (value: string | undefined, fallback = 0): number => {
  const n = Number(value);
  return value !== undefined && Number.isFinite(n) ? n : fallback;
};

const parseBattle = (raw: Record<string, string>): BattleRecord | null => {
  if (!raw.day) return null;
  const winner = raw.winner ?? '';
  return {
    day: raw.day,
    pollId: raw.pollId ?? '',
    question: raw.question ?? '',
    optionA: raw.optionA ?? 'A',
    optionB: raw.optionB ?? 'B',
    emojiA: raw.emojiA ?? '',
    emojiB: raw.emojiB ?? '',
    suggestedBy: raw.suggestedBy ?? '',
    status: raw.status === 'closed' ? 'closed' : 'open',
    postId: raw.postId ?? '',
    countA: num(raw.countA),
    countB: num(raw.countB),
    sizeA: num(raw.sizeA, MIN_SEA_SIZE),
    sizeB: num(raw.sizeB, MIN_SEA_SIZE),
    sunkA: num(raw.sunkA),
    sunkB: num(raw.sunkB),
    lastSinkA: num(raw.lastSinkA),
    lastSinkB: num(raw.lastSinkB),
    winner:
      winner === 'A' || winner === 'B' || winner === 'draw' || winner === 'none'
        ? winner
        : '',
  };
};

export const getBattle = async (
  ctx: Ctx,
  day: string
): Promise<BattleRecord | null> =>
  parseBattle(await ctx.store.hGetAll(keys.battle(day)));

/** Crea la batalla del día. Es idempotente: si ya existe devuelve la existente. */
export const createBattle = async (
  ctx: Ctx,
  input: { day: string; poll: Poll; postId: string }
): Promise<BattleRecord> => {
  const { day, poll, postId } = input;
  const created = await ctx.store.hSetNX(keys.battle(day), 'day', day);
  if (created === 1) {
    await ctx.store.hSet(keys.battle(day), {
      pollId: poll.id,
      question: poll.question,
      optionA: poll.optionA,
      optionB: poll.optionB,
      emojiA: poll.emojiA,
      emojiB: poll.emojiB,
      suggestedBy: poll.suggestedBy ?? '',
      status: 'open',
      postId,
      countA: '0',
      countB: '0',
      sizeA: String(MIN_SEA_SIZE),
      sizeB: String(MIN_SEA_SIZE),
      sunkA: '0',
      sunkB: '0',
      lastSinkA: '0',
      lastSinkB: '0',
      winner: '',
    });
    await ctx.store.set(keys.currentDay, day);
    if (postId) await ctx.store.set(keys.postDay(postId), day);
  }
  const battle = await getBattle(ctx, day);
  if (!battle) throw new Error(`No se pudo crear la batalla ${day}`);
  return battle;
};

export const countOf = (battle: BattleRecord, side: Side): number =>
  side === 'A' ? battle.countA : battle.countB;

export const sizeOf = (battle: BattleRecord, side: Side): number =>
  side === 'A' ? battle.sizeA : battle.sizeB;

export const sunkOf = (battle: BattleRecord, side: Side): number =>
  side === 'A' ? battle.sunkA : battle.sunkB;

export const lastSinkOf = (battle: BattleRecord, side: Side): number =>
  side === 'A' ? battle.lastSinkA : battle.lastSinkB;

/** Marcador de un bando: cuánto de la flota rival ha hundido. */
export const scoreFor = (battle: BattleRecord, side: Side): SideScore => {
  const enemy = otherSide(side);
  const reachedAt = lastSinkOf(battle, enemy);
  return {
    enemyTotal: countOf(battle, enemy),
    sunkEnemy: sunkOf(battle, enemy),
    reachedAt: reachedAt > 0 ? reachedAt : null,
  };
};

export type BonusSnapshot = {
  slot: number;
  A: SideBonus;
  B: SideBonus;
};

const MAX_STORED_RATIO = 999;

const computeBonus = (battle: BattleRecord, slot: number): BonusSnapshot => {
  const cap = (b: SideBonus): SideBonus => ({
    ...b,
    ratio: Math.min(MAX_STORED_RATIO, b.ratio),
  });
  return {
    slot,
    A: cap(bonusForSide(battle.countA, battle.countB)),
    B: cap(bonusForSide(battle.countB, battle.countA)),
  };
};

/** Recalcula y guarda el bonus de la franja horaria actual. */
export const refreshBonus = async (
  ctx: Ctx,
  battle: BattleRecord
): Promise<BonusSnapshot> => {
  const snapshot = computeBonus(battle, hourSlot(ctx.now()));
  await ctx.store.hSet(keys.battle(battle.day), {
    bonus: JSON.stringify(snapshot),
  });
  return snapshot;
};

/**
 * Bonus vigente. R se recalcula cada hora: si la copia guardada es de otra franja
 * se recalcula aquí, así no depende de que el programador haya llegado a tiempo.
 */
export const getBonus = async (
  ctx: Ctx,
  battle: BattleRecord
): Promise<BonusSnapshot> => {
  const stored = await ctx.store.hGet(keys.battle(battle.day), 'bonus');
  if (stored) {
    try {
      const parsed: BonusSnapshot = JSON.parse(stored);
      if (parsed.slot === hourSlot(ctx.now())) return parsed;
    } catch {
      // copia dañada: se recalcula
    }
  }
  return refreshBonus(ctx, battle);
};
