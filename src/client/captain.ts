// Cara del capitán: su snoovatar de Reddit o, si no tiene o no se puede cargar, una insignia con un ancla.
import { getAvatar } from './api.ts';
import { el } from './dom.ts';
import { icon } from './icons.ts';

/** Pone el snoovatar en la insignia cuando la imagen ha cargado; si falla, se queda el ancla. */
const showImage = (badge: HTMLElement, url: string): void => {
  const image = new Image();
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('load', () => badge.replaceChildren(image), { once: true });
  image.addEventListener('error', () => console.warn(`No se pudo cargar el snoovatar: ${url}`), { once: true });
  image.src = url;
};

/** Círculo con el snoovatar (o el ancla de reserva). */
export const captainAvatar = (url: string | null | undefined, size: 'small' | 'large' = 'small'): HTMLElement => {
  const badge = el('span', `captain-avatar ${size}`, icon('anchor'));
  if (url) showImage(badge, url);
  return badge;
};

let mine: Promise<string | null> | null = null;

/** Snoovatar del jugador actual; se pide una vez y se recuerda. */
const myAvatar = (): Promise<string | null> => {
  mine ??= getAvatar()
    .then((response) => response.url)
    .catch(() => {
      mine = null;
      return null;
    });
  return mine;
};

/** Cabecera de una tarjeta: tu snoovatar, tu nombre de Reddit y una línea de apoyo (barco y rango). */
export const captainHeader = (username: string, subtitle: string, size: 'small' | 'large' = 'large'): HTMLElement => {
  const badge = captainAvatar(null, size);
  void myAvatar().then((url) => {
    if (url) showImage(badge, url);
  });
  return el(
    'div',
    'captain-row',
    badge,
    el('div', 'captain-text', el('strong', '', `u/${username}`), el('span', '', subtitle))
  );
};
