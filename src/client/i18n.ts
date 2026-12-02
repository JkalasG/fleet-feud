// Idioma de la interfaz: inglés por defecto, con español a un toque. Los textos van en pares tr(en, es).
import { el } from './dom.ts';

export type Lang = 'en' | 'es';

const KEY = 'fleet-feud:lang';
const listeners: (() => void)[] = [];

const load = (): Lang => {
  try {
    return localStorage.getItem(KEY) === 'es' ? 'es' : 'en';
  } catch {
    return 'en';
  }
};

let lang: Lang = load();

export const getLang = (): Lang => lang;

export const tr = (en: string, es: string): string => (lang === 'es' ? es : en);

export const setLang = (next: Lang): void => {
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Sin almacenamiento: el idioma dura lo que dure la sesión.
  }
  for (const listener of listeners) listener();
};

export const onLangChange = (listener: () => void): void => {
  listeners.push(listener);
};

/** Botón que alterna EN/ES; muestra el idioma al que se cambiaría. */
export const langButton = (): HTMLButtonElement => {
  const button = el('button', 'mode-toggle secondary', lang === 'en' ? 'ES' : 'EN');
  button.setAttribute('aria-label', tr('Cambiar a español', 'Switch to English'));
  button.addEventListener('click', () => setLang(lang === 'en' ? 'es' : 'en'));
  return button;
};

const RANKS_ES = ['Grumete', 'Marinero', 'Contramaestre', 'Capitán', 'Comodoro', 'Almirante'];
const RANKS_EN = ['Deckhand', 'Sailor', 'Boatswain', 'Captain', 'Commodore', 'Admiral'];

export const rankName = (level: number): string =>
  (lang === 'es' ? RANKS_ES : RANKS_EN)[level - 1] ?? '';

const PIECES_ES: Record<string, string> = {
  Sloop: 'Balandro',
  Frigate: 'Fragata',
  Red: 'Rojo',
  Blue: 'Azul',
  Green: 'Verde',
  Yellow: 'Amarillo',
  Purple: 'Morado',
  Orange: 'Naranja',
  Teal: 'Turquesa',
  Gold: 'Oro',
  Square: 'Cuadrada',
  Striped: 'Rayada',
  Plain: 'Lisa',
  Skull: 'Calavera',
};

export const pieceName = (label: string): string =>
  lang === 'es' ? (PIECES_ES[label] ?? label) : label;

export const unlockedName = pieceName;
