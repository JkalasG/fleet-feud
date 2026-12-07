// Disposición de los dos mares en un único mapa: el enemigo (donde se apunta) y el propio (donde se mueve el barco).
// Van en el mismo mar, separados por una línea: de lado en pantallas anchas y uno sobre otro en las verticales.

/** `x`: uno al lado del otro (enemigo a la izquierda). `z`: uno sobre otro (el propio arriba y el enemigo delante). */
export type Split = 'x' | 'z';

/** Un tablero dentro del mapa: su tamaño y la esquina noroeste (x hacia el este, z hacia el sur). */
export type BoardSlot = { size: number; x: number; z: number };

export type SeaLayout = {
  enemy: BoardSlot;
  mine: BoardSlot;
  split: Split;
  /** Extensión de los dos tableros juntos (con el hueco entre ellos). */
  width: number;
  depth: number;
};

/** Hueco entre los dos tableros: caben las coordenadas, la cuerda de boyas de cada uno y la línea que los separa. */
export const BOARD_GAP = 7;

/** Desde esta proporción ancho/alto de la pantalla los tableros van de lado; por debajo, uno sobre otro. */
const SIDE_BY_SIDE_ASPECT = 1.25;

export const splitFor = (aspect: number): Split => (aspect >= SIDE_BY_SIDE_ASPECT ? 'x' : 'z');

export const seaLayout = (enemySize: number, mineSize: number, split: Split): SeaLayout => {
  const biggest = Math.max(enemySize, mineSize);
  const centered = (size: number): number => Math.floor((biggest - size) / 2);
  if (split === 'x') {
    return {
      enemy: { size: enemySize, x: 0, z: centered(enemySize) },
      mine: { size: mineSize, x: enemySize + BOARD_GAP, z: centered(mineSize) },
      split,
      width: enemySize + BOARD_GAP + mineSize,
      depth: biggest,
    };
  }
  // Uno sobre otro: el tuyo al fondo y el enemigo delante, más cerca de la cámara y del dedo.
  return {
    enemy: { size: enemySize, x: centered(enemySize), z: mineSize + BOARD_GAP },
    mine: { size: mineSize, x: centered(mineSize), z: 0 },
    split,
    width: biggest,
    depth: mineSize + BOARD_GAP + enemySize,
  };
};

/** Punto medio de la línea que separa los dos tableros (x en `x`, z en `z`). */
export const dividerAt = (layout: SeaLayout): number =>
  layout.split === 'x' ? layout.enemy.size + BOARD_GAP / 2 : layout.mine.size + BOARD_GAP / 2;
