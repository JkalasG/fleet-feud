// Controlador de la pantalla expandida: pide el estado y decide qué pantalla mostrar.
import { ClientError, getState, join, saveShip } from './api.ts';
import { el, toast } from './dom.ts';
import { createPlay, type Play } from './play.ts';
import { renderPoll } from './poll.ts';
import { renderShipyard } from './shipyard.ts';
import { DEFAULT_LOOK } from '../shared/ship.ts';
import type { GameState } from '../shared/protocol.ts';
import type { Side } from '../shared/victory.ts';

const app = document.getElementById('app');
const POLL_MS = 20000;

let state: GameState | null = null;
let play: Play | null = null;
let overlay: HTMLElement | null = null;

const flag = (name: string): boolean => {
  try {
    return localStorage.getItem(`fleet-feud:${name}`) === '1';
  } catch {
    return false;
  }
};

const setFlag = (name: string): void => {
  try {
    localStorage.setItem(`fleet-feud:${name}`, '1');
  } catch {
    // Sin almacenamiento: se volverá a ofrecer, no pasa nada.
  }
};

const fail = (error: unknown): void => {
  toast(error instanceof ClientError ? error.message : 'Something went wrong');
};

const closeOverlay = (): void => {
  overlay?.remove();
  overlay = null;
};

/** Taller de barcos encima de lo que haya (primera vez o botón Edit). */
const openShipyard = (): void => {
  if (!state || overlay) return;
  const { ship, me } = state;
  const holder = el('div', 'modal');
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
          setFlag('ship-built');
          closeOverlay();
          if (response.state) apply(response.state);
          toast('⚓ Ship launched!');
          return true;
        } catch (error) {
          fail(error);
          return false;
        }
      },
      onSkip: () => {
        setFlag('ship-built');
        closeOverlay();
      },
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
    apply(response.state);
    if (!response.alreadyJoined && !flag('ship-built')) openShipyard();
  } catch (error) {
    fail(error);
  }
};

function apply(next: GameState | null): void {
  state = next;
  if (!next) {
    play?.dispose();
    play = null;
    show(el('p', 'hint', 'No battle today yet. Check back soon.'));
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
      });
      show(play.element);
    }
    return;
  }
  play?.dispose();
  play = null;
  show(renderPoll({ state: next, onJoin }));
}

async function refresh(): Promise<void> {
  try {
    apply((await getState()).state);
  } catch (error) {
    console.error('No se pudo actualizar el estado', error);
  }
}

// Sin tiempo real: se consulta cada 20 s solo con el juego visible, y al volver a verlo.
setInterval(() => {
  if (document.visibilityState === 'visible' && play) void refresh();
}, POLL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refresh();
});

void refresh();
