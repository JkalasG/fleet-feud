// Ayudas de primera vez (burbujas cortas, una sola vez por jugador) y panel de reglas en 5 puntos.
import { el } from './dom.ts';
import { tr } from './i18n.ts';

const seen = new Set<string>();

const alreadySeen = (key: string): boolean => {
  if (seen.has(key)) return true;
  seen.add(key);
  try {
    const name = `fleet-feud:hint:${key}`;
    if (localStorage.getItem(name)) return true;
    localStorage.setItem(name, '1');
  } catch {
    // Sin almacenamiento: se recuerda solo durante la sesión.
  }
  return false;
};

/** Muestra una burbuja la primera vez que se pide con esta clave. Se cierra tocando o con "Got it". */
export const hint = (key: string, text: string): void => {
  if (alreadySeen(key)) return;
  const gotIt = el('button', 'hint-ok', tr('Got it', 'Entendido'));
  const bubble = el('div', 'hint-bubble', el('span', '', text), gotIt);
  const close = (): void => bubble.remove();
  gotIt.addEventListener('click', close);
  bubble.addEventListener('click', close);
  document.body.append(bubble);
  setTimeout(close, 9000);
};

const RULES = (): string[] => [
  tr('Pick a side. Your ship joins that fleet.', 'Elige un bando. Tu barco se une a esa flota.'),
  tr('1 shot every hour at the enemy sea.', '1 disparo cada hora al mar enemigo.'),
  tr('Sunk? You become a spy and reveal enemy ships.', '¿Hundido? Te conviertes en espía y revelas barcos enemigos.'),
  tr('Spotted? Move your ship (once a day).', '¿Localizado? Mueve tu barco (una vez al día).'),
  tr('Highest % of the enemy fleet sunk wins at midnight UTC.', 'Gana quien hunda más % de la flota enemiga a medianoche UTC.'),
];

export const showRules = (): void => {
  const close = el('button', '', tr('Got it', 'Entendido'));
  const card = el(
    'div',
    'modal-card',
    el('h3', '', tr('How to play', 'Cómo se juega')),
    el('ol', 'rules', ...RULES().map((rule) => el('li', '', rule))),
    close
  );
  const overlay = el('div', 'modal', card);
  close.addEventListener('click', () => overlay.remove());
  document.body.append(overlay);
};
