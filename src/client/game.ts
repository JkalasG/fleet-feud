// Controlador de la pantalla expandida: pide el estado y decide qué pantalla mostrar.
import { ClientError, getState, join, shoot, spy } from './api.ts';
import { renderBattle } from './battle.ts';
import { el, toast } from './dom.ts';
import { renderPoll } from './poll.ts';
import type { GameState } from '../shared/protocol.ts';
import type { Cell } from '../shared/sea.ts';
import type { Side } from '../shared/victory.ts';

const app = document.getElementById('app');

let state: GameState | null = null;

const show = (...nodes: (HTMLElement | string)[]): void => {
  app?.replaceChildren(...nodes);
};

const fail = (error: unknown): void => {
  toast(error instanceof ClientError ? error.message : 'Something went wrong');
};

const render = (): void => {
  if (!state) {
    show(el('p', 'hint', 'No battle today yet. Check back soon.'));
    return;
  }
  if (state.me || state.battle.status === 'closed') {
    show(renderBattle({ state, onShoot, onSpy }));
  } else {
    show(renderPoll({ state, onJoin }));
  }
};

const apply = (next: GameState): void => {
  state = next;
  render();
};

const onJoin = async (side: Side): Promise<void> => {
  try {
    apply((await join({ side })).state);
  } catch (error) {
    fail(error);
  }
};

const onShoot = async (cell: Cell): Promise<void> => {
  try {
    const response = await shoot(cell);
    for (const sunk of response.sunk) toast(`💥 You sunk ${sunk.shipName} (u/${sunk.username})!`);
    if (response.sunk.length === 0) {
      const hits = response.cells.filter((c) => c.result === 'hit').length;
      toast(hits > 0 ? `💥 ${hits} hit${hits > 1 ? 's' : ''}` : '💧 Water');
    }
    apply(response.state);
  } catch (error) {
    fail(error);
    await refresh();
  }
};

const onSpy = async (cell: Cell): Promise<void> => {
  try {
    const response = await spy(cell);
    toast(
      response.spotted.length > 0
        ? `🕵️ Spotted ${response.spotted.length} enemy ship(s)`
        : '🕵️ Nothing here'
    );
    apply(response.state);
  } catch (error) {
    fail(error);
    await refresh();
  }
};

const refresh = async (): Promise<void> => {
  try {
    state = (await getState()).state;
    render();
  } catch (error) {
    fail(error);
  }
};

void refresh();
