// Qué mapa ve cada jugador: uno distinto cada día para todos, y otros que se pueden elegir al desbloquearlos.
// El modo rápido no usa estas reglas: empieza en el de lava y deja elegir cualquiera.
import { dayNumber } from '../shared/polls.ts';
import { DEFAULT_THEME, SCENE_THEMES, type SceneTheme } from './seaView.ts';

/** Nivel de rango al que se desbloquea cada mapa. El archipiélago además se abre con el primer impacto. */
export const MAP_LEVEL: Record<SceneTheme, number> = {
  archipelago: 2,
  canyon: 3,
  atoll: 4,
  graveyard: 5,
  lava: 6,
};

export type MapProgress = {
  /** Nivel de rango según la XP acumulada. */
  level: number;
  /** Batallas terminadas. */
  played: number;
  /** Daño causado en la batalla de hoy. */
  damageToday: number;
};

export const isMapUnlocked = (theme: SceneTheme, progress: MapProgress): boolean =>
  progress.level >= MAP_LEVEL[theme] ||
  (theme === 'archipelago' && (progress.played > 0 || progress.damageToday > 0));

/** Mapa del día ('YYYY-MM-DD'): recorre los cinco en desorden y nunca repite dos días seguidos. */
export const mapOfDay = (day: string): SceneTheme =>
  SCENE_THEMES[(dayNumber(day) * 3) % SCENE_THEMES.length] ?? DEFAULT_THEME;

/** El mapa elegido por el jugador si lo tiene desbloqueado; si no, el del día. */
export const playerMap = (day: string, chosen: string | null, progress: MapProgress): SceneTheme =>
  SCENE_THEMES.find((theme) => theme === chosen && isMapUnlocked(theme, progress)) ?? mapOfDay(day);

const CHOICE_KEY = 'fleet-feud:map';

export const readMapChoice = (): string | null => {
  try {
    return localStorage.getItem(CHOICE_KEY);
  } catch {
    return null;
  }
};

/** `null` vuelve al mapa del día. */
export const saveMapChoice = (theme: SceneTheme | null): void => {
  try {
    if (theme === null) localStorage.removeItem(CHOICE_KEY);
    else localStorage.setItem(CHOICE_KEY, theme);
  } catch {
    // Sin almacenamiento disponible: la elección solo dura la sesión.
  }
};
