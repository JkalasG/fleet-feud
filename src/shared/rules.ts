// Reglas del combate que comparten servidor, modo práctica y cliente. Sin dependencias de runtime.

/** Puntos de vida de cada barco al empezar el día. */
export const MAX_HP = 15;

/**
 * Escala del termómetro de puntería, de arriba abajo: el daño es el número de la franja donde se detiene el
 * indicador. El centro es el mejor impacto y los extremos, los peores.
 */
export const DAMAGE_SCALE = [1, 2, 3, 4, 5, 4, 3, 2, 1] as const;
/**
 * Altura relativa de cada franja (mismo orden que la escala): las de poco daño son grandes y la del 5, la más
 * pequeña, así que el golpe fuerte es el más difícil de clavar. El indicador recorre la escala a ritmo constante,
 * por eso el tamaño de la franja es la probabilidad de caer en ella.
 */
export const BAND_SIZES = [10, 8, 6, 5, 4, 5, 6, 8, 10] as const;
const BAND_TOTAL = BAND_SIZES.reduce((sum, size) => sum + size, 0);
export const MIN_DAMAGE = 1;
export const MAX_DAMAGE = 5;

/** Disparos que se pueden tener guardados, y lo que tarda en volver cada uno. */
export const MAX_SHOTS = 3;
export const SHOT_RECHARGE_MS = 20 * 60_000;

/** Lo que tarda el indicador del termómetro en bajar y volver a subir. */
export const THERMOMETER_PERIOD_MS = 2400;

/** ¿Es un daño que puede salir del termómetro? */
export const isDamage = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= MIN_DAMAGE && value <= MAX_DAMAGE;

/** Vida que le queda a un barco que ha recibido `taken` puntos de daño. */
export const hpLeft = (taken: number): number => Math.max(0, MAX_HP - taken);

/** Franja del termómetro (posición en `DAMAGE_SCALE`) en la posición `position` (0 = arriba del todo, 1 = abajo). */
export const bandAt = (position: number): number => {
  const target = Math.min(1, Math.max(0, position)) * BAND_TOTAL;
  let edge = 0;
  for (let index = 0; index < BAND_SIZES.length; index += 1) {
    edge += BAND_SIZES[index] ?? 0;
    if (target < edge) return index;
  }
  return BAND_SIZES.length - 1;
};

/** Daño de la franja del termómetro en la posición `position` (0 = arriba del todo, 1 = abajo del todo). */
export const damageAt = (position: number): number => DAMAGE_SCALE[bandAt(position)] ?? MIN_DAMAGE;

/** Posición del indicador a los `elapsed` ms de empezar a apuntar: baja y sube sin parar (0 arriba, 1 abajo). */
export const thermometerPosition = (elapsed: number, period: number = THERMOMETER_PERIOD_MS): number => {
  const phase = (((elapsed % period) + period) % period) / period;
  return phase < 0.5 ? phase * 2 : 2 - phase * 2;
};

/**
 * Los disparos guardados se cuentan por huecos de 20 minutos desde que el jugador entró: cada hueco da un disparo,
 * que dura tres huecos como mucho (por eso el tope es 3). El hueco 0 es el de la entrada, así que se empieza con los
 * tres cargados.
 */
export const shotSlotAt = (joinedAt: number, now: number): number =>
  Math.max(0, Math.floor((now - joinedAt) / SHOT_RECHARGE_MS));

/** Huecos cuyo disparo todavía se puede gastar, del más viejo al más nuevo. */
export const usableShotSlots = (current: number): number[] => {
  const out: number[] = [];
  for (let slot = current - (MAX_SHOTS - 1); slot <= current; slot += 1) out.push(slot);
  return out;
};

/** Momento en que empieza el hueco siguiente al actual, cuando llega el próximo disparo. */
export const nextShotSlotAt = (joinedAt: number, now: number): number =>
  joinedAt + (shotSlotAt(joinedAt, now) + 1) * SHOT_RECHARGE_MS;
