// Ayudas de primera vez (burbujas cortas, una sola vez por jugador) y panel de reglas en 5 puntos.
import { el } from './dom.ts';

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
  const gotIt = el('button', 'hint-ok', 'Got it');
  const bubble = el('div', 'hint-bubble', el('span', '', text), gotIt);
  const close = (): void => bubble.remove();
  gotIt.addEventListener('click', close);
  bubble.addEventListener('click', close);
  document.body.append(bubble);
  setTimeout(close, 9000);
};

const RULES = [
  'Pick a side. Your ship joins that fleet.',
  '1 shot every hour at the enemy sea.',
  'Sunk? You become a spy and reveal enemy ships.',
  'Spotted? Move your ship (once a day).',
  'Highest % of the enemy fleet sunk wins at midnight UTC.',
];

export const showRules = (): void => {
  const close = el('button', '', 'Got it');
  const card = el(
    'div',
    'modal-card',
    el('h3', '', 'How to play'),
    el('ol', 'rules', ...RULES.map((rule) => el('li', '', rule))),
    close
  );
  const overlay = el('div', 'modal', card);
  close.addEventListener('click', () => overlay.remove());
  document.body.append(overlay);
};
