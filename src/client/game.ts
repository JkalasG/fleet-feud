// Controlador de la pantalla expandida: pide el estado y decide qué pantalla mostrar.
import { ClientError, errorText, getState, join, saveShip } from './api.ts';
import { context, navigateTo } from '@devvit/web/client';
import { el, toast } from './dom.ts';
import { showQuickIntro } from './hints.ts';
import { onLangChange, tr } from './i18n.ts';
import { icon } from './icons.ts';
import { createPlay, type Play } from './play.ts';
import { renderPoll } from './poll.ts';
import { startPractice, type PracticeSession } from './practice.ts';
import { renderShipyard } from './shipyard.ts';
import { DEFAULT_LOOK } from '../shared/ship.ts';
import type { GameState } from '../shared/protocol.ts';
import type { Side } from '../shared/victory.ts';

const app = document.getElementById('app');
const POLL_MS = 20000;

let state: GameState | null = null;
let play: Play | null = null;
let overlay: HTMLElement | null = null;
// Modo práctica: mientras está activo, los datos del servidor no sustituyen la pantalla.
let session: PracticeSession | null = null;

const fail = (error: unknown): void => {
  if (error instanceof ClientError && error.code === 'banned') {
    play?.dispose();
    play = null;
    show(el('div', 'center-state', el('h2', 'big-icon', icon('ban')), el('p', 'hint', errorText(error))));
    return;
  }
  toast(errorText(error));
};

const loading = (): HTMLElement =>
  el(
    'div',
    'center-state',
    el('div', 'waves', el('span', '', icon('waves')), el('span', '', icon('anchor')), el('span', '', icon('waves'))),
    el('p', 'hint', tr('Loading the fleet…', 'Cargando la flota…'))
  );

const closeOverlay = (): void => {
  overlay?.remove();
  overlay = null;
};

/** Taller de barcos encima de lo que haya (botón Edit). Se entra a batallar con el barco por defecto. */
const openShipyard = (): void => {
  if (!state || overlay) return;
  const { ship, me } = state;
  const holder = el('div', 'modal shipyard-modal');
  holder.style.alignItems = 'stretch';
  holder.style.background = 'var(--sea-deep)';
  holder.append(
    renderShipyard({
      name: ship?.name ?? me?.shipName ?? '',
      look: ship?.look ?? DEFAULT_LOOK,
      xp: ship?.xp ?? 0,
      onSave: async (name, look) => {
        try {
          const response = await saveShip({ name, look });
          closeOverlay();
          if (response.state) apply(response.state);
          toast(tr('Ship launched!', '¡Barco botado!'), 'anchor');
          return true;
        } catch (error) {
          fail(error);
          return false;
        }
      },
      onSkip: closeOverlay,
    })
  );
  overlay = holder;
  document.body.append(holder);
};

const show = (...nodes: HTMLElement[]): void => {
  app?.replaceChildren(...nodes);
};

const onJoin = async (side: Side): Promise<void> => {
  try {
    const response = await join({ side });
    // Directo a la batalla: el barco se puede personalizar luego con el botón Editar.
    apply(response.state);
  } catch (error) {
    fail(error);
  }
};

const mountPractice = (): void => {
  if (!session) return;
  play?.dispose();
  const current = session;
  play = createPlay({
    initial: current.state(),
    onState: () => undefined,
    onEdit: openShipyard,
    onRefresh: async () => undefined,
    api: current.api,
    practice: { session: current, onRestart: beginPractice, onNormal: playNormal },
  });
  show(play.element);
};

function beginPractice(): void {
  closeOverlay();
  session = startPractice(state?.ship ?? null);
  mountPractice();
}

/** Entrar al modo rápido desde la batalla real: primero se explica qué cambia. */
function openQuickMode(): void {
  beginPractice();
  showQuickIntro(playNormal);
}

/** Jugador normal: la batalla de este post o, si ya cerró, el post de la batalla de hoy. */
function playNormal(): void {
  if (state?.battle.status === 'closed' && state.todayPostId) {
    navigateTo(`https://www.reddit.com/comments/${state.todayPostId.replace('t3_', '')}`);
    return;
  }
  exitPractice();
}

function exitPractice(): void {
  session = null;
  play?.dispose();
  play = null;
  apply(state);
}

function apply(next: GameState | null): void {
  state = next;
  if (session) return;
  if (!next) {
    play?.dispose();
    play = null;
    show(el('p', 'hint', tr('No battle today yet. Check back soon.', 'Todavía no hay batalla hoy. Vuelve pronto.')));
    return;
  }
  if (next.me || next.battle.status === 'closed') {
    if (play) {
      play.update(next);
    } else {
      play = createPlay({
        initial: next,
        onState: (value) => {
          state = value;
        },
        onEdit: openShipyard,
        onRefresh: refresh,
        onPractice: openQuickMode,
      });
      show(play.element);
    }
    return;
  }
  play?.dispose();
  play = null;
  show(renderPoll({ state: next, onJoin, canPlay: Boolean(context.userId), onPractice: openQuickMode }));
}

// Con la red caída se reintenta con espera creciente (1, 2, 4… hasta 30 s). Pedir el estado no cambia nada.
let retryDelay = 1000;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

async function refresh(): Promise<void> {
  try {
    apply((await getState()).state);
    retryDelay = 1000;
  } catch (error) {
    console.error('No se pudo actualizar el estado', error);
    if (error instanceof ClientError) return;
    toast(tr('Connection lost. Retrying…', 'Conexión perdida. Reintentando…'));
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void refresh(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  }
}

// Sin tiempo real: se consulta cada 20 s solo con el juego visible, y al volver a verlo.
setInterval(() => {
  if (document.visibilityState === 'visible' && play) void refresh();
}, POLL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refresh();
});

// Al cambiar de idioma se reconstruye la pantalla actual con el mismo estado.
onLangChange(() => {
  closeOverlay();
  if (session) {
    mountPractice();
    return;
  }
  play?.dispose();
  play = null;
  apply(state);
});

show(loading());
void refresh();
