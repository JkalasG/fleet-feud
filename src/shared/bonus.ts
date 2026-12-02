// Bonus de bando pequeño (diseño 6.2). Sin dependencias de runtime.
import type { ShapeName } from './sea';

export type BonusTier = {
  /** Proporción mínima R (incluida) a partir de la cual aplica este escalón. */
  minRatio: number;
  shot: ShapeName;
  spy: ShapeName;
};

/** Tabla inicial; se ajustará tras las pruebas. Ordenada de menor a mayor R. */
export const BONUS_TABLE: readonly BonusTier[] = [
  { minRatio: 0, shot: 'single', spy: 'square3' },
  { minRatio: 1.5, shot: 'line3', spy: 'bigCross' },
  { minRatio: 2.5, shot: 'cross5', spy: 'square4' },
  { minRatio: 4, shot: 'square3', spy: 'square5' },
  { minRatio: 7, shot: 'diamond13', spy: 'square5Tips' },
];

/** R = jugadores del bando grande ÷ jugadores del bando pequeño. Con 0 jugadores en un bando no hay batalla. */
export const bonusRatio = (sideA: number, sideB: number): number => {
  const big = Math.max(sideA, sideB);
  const small = Math.min(sideA, sideB);
  if (small <= 0) return big > 0 ? Infinity : 1;
  return big / small;
};

export const tierForRatio = (ratio: number): BonusTier => {
  let chosen: BonusTier = BONUS_TABLE[0] as BonusTier;
  for (const tier of BONUS_TABLE) {
    if (ratio >= tier.minRatio) chosen = tier;
  }
  return chosen;
};

export type SideBonus = {
  ratio: number;
  shot: ShapeName;
  spy: ShapeName;
};

/**
 * Bonus que recibe `mySide` dado el tamaño de ambos bandos.
 * Solo el bando estrictamente más pequeño recibe bonus; el grande (o el empate) usa la base.
 */
export const bonusForSide = (mySide: number, otherSide: number): SideBonus => {
  const ratio = bonusRatio(mySide, otherSide);
  const base = BONUS_TABLE[0] as BonusTier;
  if (mySide >= otherSide) {
    return { ratio, shot: base.shot, spy: base.spy };
  }
  const tier = tierForRatio(ratio);
  return { ratio, shot: tier.shot, spy: tier.spy };
};
