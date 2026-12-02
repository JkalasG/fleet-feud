// Mar jugable: un único contenedor que muestra la escena 3D o el tablero 2D.
// three.js se carga con import() dinámico solo al entrar al juego, nunca en la portada.
import type { Cell } from '../shared/sea.ts';
import { createBoard } from './board.ts';
import { el } from './dom.ts';
import type { BoardData, SeaEffect, SeaView } from './seaView.ts';

export type SeaMode = '2d' | '3d';

export type Sea = SeaView & {
  mode: () => SeaMode;
  setMode: (mode: SeaMode) => Promise<void>;
  /** Avisa de cambios de modo (por ejemplo, cuando la calidad automática pasa a 2D). */
  onModeChange: (listener: (mode: SeaMode) => void) => void;
};

const STORAGE_KEY = 'fleet-feud:mode';

const hasWebGL = (): boolean => {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
};

const savedMode = (): SeaMode => {
  try {
    return localStorage.getItem(STORAGE_KEY) === '2d' ? '2d' : '3d';
  } catch {
    return '3d';
  }
};

const remember = (mode: SeaMode): void => {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Sin almacenamiento disponible: la preferencia solo dura la sesión.
  }
};

export const createSea = (onSelect: (cell: Cell) => void): Sea => {
  const host = el('div', 'sea-host');
  let current: SeaView | null = null;
  let mode: SeaMode = '2d';
  let last: BoardData | null = null;
  let listener: (mode: SeaMode) => void = () => undefined;
  let generation = 0;
  let lastSignature = '';

  const mount = (view: SeaView, next: SeaMode): void => {
    current?.dispose();
    current = view;
    mode = next;
    host.replaceChildren(view.element);
    lastSignature = '';
    if (last) view.draw(last);
    listener(next);
  };

  const show2d = (): void => mount(createBoard(onSelect), '2d');

  const show3d = async (): Promise<void> => {
    const ticket = (generation += 1);
    if (!hasWebGL()) {
      show2d();
      return;
    }
    try {
      const { createScene } = await import('./scene3d.ts');
      if (ticket !== generation) return;
      mount(createScene({ onSelect, onLost: show2d }), '3d');
    } catch (error) {
      console.error('No se pudo iniciar la escena 3D', error);
      show2d();
    }
  };

  // Se arranca en 2D (instantáneo) y se pasa a 3D en cuanto carga.
  show2d();
  if (savedMode() === '3d') void show3d();

  return {
    element: host,
    draw: (data) => {
      // Si nada cambió (por ejemplo, el sondeo devolvió lo mismo) no se repinta.
      const signature = JSON.stringify(data);
      if (signature === lastSignature && current) return;
      lastSignature = signature;
      last = data;
      current?.draw(data);
    },
    // Si una animación no termina (pestaña oculta, equipo lento), el juego no se queda bloqueado esperándola.
    play: (effect: SeaEffect) =>
      Promise.race([
        current?.play(effect) ?? Promise.resolve(),
        new Promise<void>((resolve) => setTimeout(resolve, 3500)),
      ]),
    dispose: () => {
      generation += 1;
      current?.dispose();
    },
    mode: () => mode,
    setMode: async (next) => {
      remember(next);
      if (next === '2d') {
        generation += 1;
        show2d();
      } else {
        await show3d();
      }
    },
    onModeChange: (fn) => {
      listener = fn;
    },
  };
};
