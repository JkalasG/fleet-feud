// Termómetro de puntería: un indicador baja y sube sin parar por una escala de 1 a 5 y vuelta a 1. Al disparar se
// detiene en la franja donde está y ese número es el daño del disparo.
import { damageAt, DAMAGE_SCALE, thermometerPosition } from '../shared/rules.ts';
import { el } from './dom.ts';

export type Thermometer = {
  element: HTMLElement;
  /** Con `true` el indicador empieza a moverse (si no se movía ya); con `false` se apaga y se queda quieto. */
  setRunning: (running: boolean) => void;
  /** Detiene el indicador donde está y devuelve el daño de esa franja. */
  stop: () => number;
  /** Apaga el indicador tras un disparo, hasta que vuelva a pedirse `setRunning(true)`. */
  release: () => void;
  dispose: () => void;
};

type Mode = 'idle' | 'running' | 'locked';

export const createThermometer = (): Thermometer => {
  const segments = DAMAGE_SCALE.map((damage) => {
    const segment = el('span', 'thermo-seg', String(damage));
    segment.dataset.damage = String(damage);
    return segment;
  });
  const scale = el('div', 'thermo-scale', ...segments);
  const mark = el('i', 'thermo-mark');
  const element = el('div', 'thermo', scale, mark);
  element.setAttribute('aria-hidden', 'true');
  element.dataset.mode = 'idle';

  let mode: Mode = 'idle';
  let startedAt = 0;
  let frame = 0;
  let lit = -1;

  const setMode = (next: Mode): void => {
    mode = next;
    element.dataset.mode = next;
  };

  const paint = (position: number): void => {
    mark.style.setProperty('--pos', String(position));
    const index = Math.min(DAMAGE_SCALE.length - 1, Math.max(0, Math.floor(position * DAMAGE_SCALE.length)));
    if (index === lit) return;
    segments[lit]?.classList.remove('on');
    segments[index]?.classList.add('on');
    lit = index;
  };

  const clear = (): void => {
    segments[lit]?.classList.remove('on');
    lit = -1;
  };

  const tick = (now: number): void => {
    paint(thermometerPosition(now - startedAt));
    frame = requestAnimationFrame(tick);
  };

  const halt = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
  };

  return {
    element,
    setRunning: (running) => {
      if (running) {
        if (mode === 'running') return;
        setMode('running');
        startedAt = performance.now();
        frame = requestAnimationFrame(tick);
        return;
      }
      if (mode === 'idle') return;
      halt();
      clear();
      setMode('idle');
    },
    stop: () => {
      const now = performance.now();
      if (mode !== 'running') startedAt = now;
      halt();
      const position = thermometerPosition(now - startedAt);
      setMode('locked');
      paint(position);
      return damageAt(position);
    },
    release: () => {
      halt();
      clear();
      setMode('idle');
    },
    dispose: halt,
  };
};
