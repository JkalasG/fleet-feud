// Condiciones de victoria (diseño 7.1). Sin dependencias.

export type Side = 'A' | 'B';

export type SideScore = {
  /** Barcos del bando contrario al empezar a contar (sus barcos totales). */
  enemyTotal: number;
  /** Barcos enemigos hundidos por este bando. */
  sunkEnemy: number;
  /** Momento (ms) del último hundimiento de este bando, o null si no hundió ninguno. */
  reachedAt: number | null;
};

export type Outcome = Side | 'draw' | 'none';

/** % de la flota rival hundida, de 0 a 1. */
export const sunkFraction = (score: SideScore): number =>
  score.enemyTotal > 0 ? Math.min(1, score.sunkEnemy / score.enemyTotal) : 0;

/** Victoria inmediata: se hundió el 100 % de la flota rival. */
export const isTotalVictory = (score: SideScore): boolean =>
  score.enemyTotal > 0 && score.sunkEnemy >= score.enemyTotal;

/**
 * Decide el ganador al cierre.
 * - 'none' si algún bando no tiene jugadores (no hay batalla).
 * - Gana el mayor % hundido; se compara con productos cruzados para evitar decimales.
 * - Desempate: gana quien alcanzó ese porcentaje antes (reachedAt menor).
 * - 'draw' si siguen empatados (por ejemplo, 0 % en ambos).
 */
export const decideOutcome = (a: SideScore, b: SideScore): Outcome => {
  if (a.enemyTotal <= 0 || b.enemyTotal <= 0) return 'none';

  const left = a.sunkEnemy * b.enemyTotal;
  const right = b.sunkEnemy * a.enemyTotal;
  if (left > right) return 'A';
  if (right > left) return 'B';

  if (a.sunkEnemy === 0) return 'draw';
  if (a.reachedAt !== null && b.reachedAt !== null) {
    if (a.reachedAt < b.reachedAt) return 'A';
    if (b.reachedAt < a.reachedAt) return 'B';
  }
  return 'draw';
};

export const otherSide = (side: Side): Side => (side === 'A' ? 'B' : 'A');
