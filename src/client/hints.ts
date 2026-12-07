// Ayudas de primera vez (burbujas cortas, una sola vez por jugador) y panel de reglas.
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
  tr(
    'Every ship has 15 HP. Tap a square, then press Fire: the thermometer stops where it is and that number (1 to 5) is the damage. The small bands hit hardest.',
    'Cada barco tiene 15 de vida. Toca una casilla y pulsa Disparar: el termómetro se para donde esté y ese número (de 1 a 5) es el daño. Las franjas pequeñas son las que más pegan.'
  ),
  tr('You keep up to 3 shots and a new one charges every 20 minutes.', 'Guardas hasta 3 disparos y se carga uno nuevo cada 20 minutos.'),
  tr('At 0 HP you are sunk and become a spy: once an hour you reveal enemy ships.', 'Con 0 de vida te hunden y te conviertes en espía: una vez por hora revelas barcos enemigos.'),
  tr('Spotted? Move your ship (once a day). Your damage stays, but the enemy loses track of you.', '¿Localizado? Mueve tu barco (una vez al día). Conservas el daño, pero el enemigo te pierde de vista.'),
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
