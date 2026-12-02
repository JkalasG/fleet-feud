// XP, rangos y rachas (diseño 8). Sin dependencias.

export const XP = {
  participate: 10,
  sink: 50,
  spySink: 25,
  survive: 30,
  win: 20,
  streakPerDay: 5,
  streakMax: 35,
} as const;

export type Rank = {
  level: number;
  name: string;
  minXp: number;
  unlock: string;
};

export const RANKS: readonly Rank[] = [
  { level: 1, name: 'Grumete', minXp: 0, unlock: 'Piezas básicas' },
  { level: 2, name: 'Marinero', minXp: 100, unlock: 'Nuevas velas' },
  { level: 3, name: 'Contramaestre', minXp: 300, unlock: 'Nuevos colores' },
  { level: 4, name: 'Capitán', minXp: 600, unlock: 'Nuevos cascos' },
  { level: 5, name: 'Comodoro', minXp: 1000, unlock: 'Banderas especiales' },
  { level: 6, name: 'Almirante', minXp: 1600, unlock: 'Pieza dorada exclusiva' },
];

export const rankForXp = (xp: number): Rank => {
  let chosen = RANKS[0] as Rank;
  for (const rank of RANKS) {
    if (xp >= rank.minXp) chosen = rank;
  }
  return chosen;
};

/**
 * Bonus de racha. `streakDays` cuenta los días seguidos jugados incluyendo hoy;
 * el primer día no tiene bonus y cada día seguido suma 5, hasta 35.
 */
export const streakBonus = (streakDays: number): number =>
  Math.min(XP.streakMax, XP.streakPerDay * Math.max(0, streakDays - 1));

export type DayResult = {
  sinks: number;
  spySinks: number;
  survived: boolean;
  won: boolean;
  streakDays: number;
};

/** XP ganada por un jugador en una batalla (todo jugador que se unió participó). */
export const xpForDay = (r: DayResult): number =>
  XP.participate +
  r.sinks * XP.sink +
  r.spySinks * XP.spySink +
  (r.survived ? XP.survive : 0) +
  (r.won ? XP.win : 0) +
  streakBonus(r.streakDays);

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
