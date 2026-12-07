// Pantalla 5: tarjeta de resultados del día (definitiva si la batalla cerró, provisional si no).
import { context, navigateTo } from '@devvit/web/client';
import type { GameState } from '../shared/protocol.ts';
import { RANKS, rankForXp } from '../shared/progression.ts';
import { piecesUnlockedAt } from '../shared/ship.ts';
import { el, formatClock, toast } from './dom.ts';
import { rankName, tr, unlockedName } from './i18n.ts';
import { labeled, sideMark } from './icons.ts';
import { showLeaderboard } from './leaderboard.ts';

const postUrl = (): string | null =>
  context.postId ? `https://www.reddit.com/comments/${context.postId.replace('t3_', '')}` : null;

const proposedComment = (state: GameState): string => {
  const { battle, me, result } = state;
  const side = result?.side ?? me?.side ?? 'A';
  const option = side === 'A' ? battle.optionA : battle.optionB;
  const emoji = side === 'A' ? battle.emojiA : battle.emojiB;
  const sunk = (result?.sinks ?? me?.sinks ?? 0) + (result?.spySinks ?? me?.spySinks ?? 0);
  const ships = `${sunk} ${sunk === 1 ? 'ship' : 'ships'}`;
  return `I sank ${ships} for Team ${option} ${side === 'A' ? '▲' : '●'} ${emoji} #FleetFeud`;
};

const copy = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

const nextBattleText = (state: GameState, offset: number): string => {
  const left = state.battle.endsAt - (Date.now() + offset);
  return left > 0
    ? tr(`Next battle in ${formatClock(left)}`, `Próxima batalla en ${formatClock(left)}`)
    : tr('A new battle is starting…', 'Empieza una nueva batalla…');
};

const stat = (label: HTMLElement, value: string): HTMLElement =>
  el('div', 'stat', el('span', '', label), el('strong', '', value));

export const showResults = (state: GameState): void => {
  const { battle, me, result, ship } = state;
  const closed = battle.status === 'closed';
  const offset = state.now - Date.now();

  const title = !closed
    ? labeled('anchor', tr('Battle in progress', 'Batalla en curso'))
    : battle.winner === 'draw'
      ? labeled('handshake', tr('DRAW', 'EMPATE'))
      : result
        ? result.won
          ? labeled('trophy', tr('VICTORY!', '¡VICTORIA!'))
          : labeled('anchor', tr('DEFEAT', 'DERROTA'))
        : labeled('flag', tr('Battle over', 'Batalla terminada'));

  const sinks = result?.sinks ?? me?.sinks ?? 0;
  const scans = result?.spySinks ?? me?.spySinks ?? 0;
  const survived = result ? result.survived : me?.alive;
  const streak = result?.streak ?? ship?.streak ?? 0;

  const card = el(
    'div',
    'modal-card results',
    el('h2', '', title),
    el(
      'div',
      'versus-line',
      el('span', 'a', sideMark('A'), `${battle.optionA} ${battle.percentA}%`),
      el('span', '', tr('vs', 'vs')),
      el('span', 'b', `${battle.percentB}% ${battle.optionB}`, sideMark('B', 'after'))
    )
  );

  if (me) {
    const totalXp = result?.totalXp ?? ship?.xp ?? 0;
    const rank = rankForXp(totalXp);
    const next = RANKS.find((candidate) => candidate.level === rank.level + 1);
    const span = next ? next.minXp - rank.minXp : 1;
    const progress = next ? Math.min(1, (totalXp - rank.minXp) / span) : 1;
    const fill = el('div', 'xp-fill');
    fill.style.transform = 'scaleX(0)';
    // Se anima con transform (no con width) para no recalcular el diseño.
    requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.transform = `scaleX(${progress})`)));

    card.append(
      el('p', 'ship-line', `${ship?.name ?? me.shipName} · ${tr('Rank', 'Rango')} ${rank.level} ${rankName(rank.level)}`),
      stat(labeled('flame', tr('Ships sunk', 'Barcos hundidos')), String(sinks)),
      stat(labeled('scan-eye', tr('Spy sinkings', 'Hundidos por espionaje')), String(scans)),
      stat(labeled('circle-check', tr('Survived', 'Sobrevivió')), survived ? tr('Yes', 'Sí') : tr('No', 'No')),
      stat(labeled('zap', tr('Streak', 'Racha')), tr(`${streak} ${streak === 1 ? 'day' : 'days'}`, `${streak} ${streak === 1 ? 'día' : 'días'}`)),
      el(
        'div',
        'xp',
        el('span', '', result ? `+${result.xp} XP` : tr('XP is awarded when the battle ends', 'La XP se otorga al terminar la batalla')),
        el('div', 'xp-bar', fill),
        el('small', '', next ? tr(`${totalXp} / ${next.minXp} XP to ${rankName(next.level)}`, `${totalXp} / ${next.minXp} XP para ${rankName(next.level)}`) : tr(`${totalXp} XP · max rank`, `${totalXp} XP · rango máximo`))
      )
    );

    if (result?.leveledUp) {
      const unlocked = piecesUnlockedAt(result.level).map((piece) => unlockedName(piece.label));
      card.append(
        el(
          'p',
          'promoted',
          labeled('medal', tr(`Promoted to ${rankName(result.level)}!`, `¡Ascendido a ${rankName(result.level)}!`)),
          unlocked.length > 0 ? tr(` Unlocked: ${unlocked.join(', ')}`, ` Desbloqueado: ${unlocked.join(', ')}`) : ''
        )
      );
    }
  }

  const comment = el('button', 'fire a', labeled('message-circle', tr('Comment your result', 'Comenta tu resultado')));
  comment.hidden = !me;
  comment.addEventListener('click', async () => {
    const copied = await copy(proposedComment(state));
    toast(copied ? tr('Copied! Paste it in the comments', '¡Copiado! Pégalo en los comentarios') : proposedComment(state), copied ? 'message-circle' : undefined);
    const url = postUrl();
    if (url) navigateTo(url);
  });

  const board = el('button', 'secondary', tr('See leaderboard', 'Ver clasificación'));
  board.addEventListener('click', () => showLeaderboard(state));
  const countdown = el('p', 'hint', nextBattleText(state, offset));
  const timer = setInterval(() => {
    countdown.textContent = nextBattleText(state, offset);
  }, 1000);
  const close = el('button', 'secondary', tr('Close', 'Cerrar'));
  const overlay = el('div', 'modal', card);
  close.addEventListener('click', () => {
    clearInterval(timer);
    overlay.remove();
  });
  card.append(comment, board, countdown, close);
  document.body.append(overlay);
};
