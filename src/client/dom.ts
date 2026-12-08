// Ayudas mínimas para construir elementos sin innerHTML (los nombres de barco son texto de usuarios).
import { icon, type IconName } from './icons.ts';

type Child = Node | string;

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
};

export const toast = (message: string, symbol?: IconName): void => {
  const node = el('div', 'toast', ...(symbol ? [icon(symbol)] : []), message);
  document.body.append(node);
  setTimeout(() => node.remove(), 3000);
};

export const formatTimeLeft = (ms: number): string => {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${minutes} min`;
};

/** Cuenta atrás mm:ss, o h:mm:ss si falta una hora o más. */
export const formatClock = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
};
