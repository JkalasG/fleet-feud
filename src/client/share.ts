// Compartir el resultado: texto propuesto para el comentario, copiado al portapapeles y salto al post.
import { context, navigateTo } from '@devvit/web/client';
import type { GameState } from '../shared/protocol.ts';
import { toast } from './dom.ts';
import { tr } from './i18n.ts';

export const postUrl = (): string | null =>
  context.postId ? `https://www.reddit.com/comments/${context.postId.replace('t3_', '')}` : null;

/** Comentario ya redactado: con la batalla abierta cuenta el daño del día; al cerrar, los barcos hundidos. */
export const proposedComment = (state: GameState): string => {
  const { battle, me, result } = state;
  const side = result?.side ?? me?.side ?? 'A';
  const option = side === 'A' ? battle.optionA : battle.optionB;
  const emoji = side === 'A' ? battle.emojiA : battle.emojiB;
  const sunk = (result?.sinks ?? me?.sinks ?? 0) + (result?.spySinks ?? me?.spySinks ?? 0);
  const ships = `${sunk} ${sunk === 1 ? 'ship' : 'ships'}`;
  const team = `Team ${option} ${side === 'A' ? '▲' : '●'} ${emoji} #FleetFeud`;
  const damage = me?.damageDealt ?? 0;
  return battle.status === 'open' && damage > 0
    ? `I dealt ${damage} damage and sank ${ships} for ${team}`
    : `I sank ${ships} for ${team}`;
};

const copy = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

/** Copia el comentario propuesto y lleva al jugador al post para pegarlo. */
export const commentResult = async (state: GameState): Promise<void> => {
  const text = proposedComment(state);
  const copied = await copy(text);
  toast(copied ? tr('Copied! Paste it in the comments', '¡Copiado! Pégalo en los comentarios') : text, copied ? 'message-circle' : undefined);
  const url = postUrl();
  if (url) navigateTo(url);
};
