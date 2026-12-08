// XP, rangos y rachas (diseño 8). Sin dependencias.

export const XP = {
  participate: 10,
  sink: 50,
  spySink: 25,
  survive: 30,
  win: 20,
  /** Cada día seguido suma este porcentaje de XP, hasta `streakMaxPercent`. */
  streakPercentPerDay: 20,
  streakMaxPercent: 100,
} as const;

export type Rank = {
  level: number;
  name: string;
  minXp: number;
  unlock: string;
};

export const RANKS: readonly Rank[] = [
  { level: 1, name: 'Deckhand', minXp: 0, unlock: 'Blue and red' },
  { level: 2, name: 'Sailor', minXp: 50, unlock: 'Green, striped sail and a map' },
  { level: 3, name: 'Boatswain', minXp: 300, unlock: 'Yellow, teal and a map' },
  { level: 4, name: 'Captain', minXp: 600, unlock: 'Purple, frigate and a map' },
  { level: 5, name: 'Commodore', minXp: 1000, unlock: 'Orange, skull flag and a map' },
  { level: 6, name: 'Admiral', minXp: 1600, unlock: 'Gold and the lava map' },
];

export const rankForXp = (xp: number): Rank => {
  let chosen = RANKS[0] as Rank;
  for (const rank of RANKS) {
    if (xp >= rank.minXp) chosen = rank;
  }
  return chosen;
};

/**
 * Porcentaje extra de XP por racha. `streakDays` cuenta los días seguidos jugados incluyendo hoy; el primer día no
 * suma nada y desde el sexto se gana el doble.
 */
export const streakPercent = (streakDays: number): number =>
  Math.min(XP.streakMaxPercent, XP.streakPercentPerDay * Math.max(0, streakDays - 1));

export type DayResult = {
  sinks: number;
  spySinks: number;
  survived: boolean;
  won: boolean;
  streakDays: number;
};

/** XP ganada por un jugador en una batalla (todo jugador que se unió participó). */
export const xpForDay = (r: DayResult): number => {
  const base =
    XP.participate +
    r.sinks * XP.sink +
    r.spySinks * XP.spySink +
    (r.survived ? XP.survive : 0) +
    (r.won ? XP.win : 0);
  return Math.round((base * (100 + streakPercent(r.streakDays))) / 100);
};

/** Racha tras jugar hoy: sigue si jugó ayer, se reinicia a 1 en otro caso. */
export const nextStreak = (
  lastPlayedDay: string | null,
  today: string,
  currentStreak: number
): number => {
  if (lastPlayedDay === today) return Math.max(1, currentStreak);
  if (lastPlayedDay !== null && lastPlayedDay === previousDay(today)) {
    return currentStreak + 1;
  }
  return 1;
};

/** Día anterior de una fecha 'YYYY-MM-DD' en UTC. */
export const previousDay = (day: string): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};
