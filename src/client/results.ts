// Pantalla 5: tarjeta de resultados del día (definitiva si la batalla cerró, provisional si no).
import type { GameState } from '../shared/protocol.ts';
import { RANKS, rankForXp, streakPercent } from '../shared/progression.ts';
import { piecesUnlockedAt } from '../shared/ship.ts';
import { captainHeader } from './captain.ts';
import { el, formatClock } from './dom.ts';
import { rankName, tr, unlockedName } from './i18n.ts';
import { labeled, sideMark } from './icons.ts';
import { showLeaderboard } from './leaderboard.ts';
import { mapName } from './mapPicker.ts';
import { MAP_LEVEL } from './maps.ts';
import { SCENE_THEMES } from './seaView.ts';
import { commentResult } from './share.ts';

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
      captainHeader(me.username, `${ship?.name ?? me.shipName} · ${tr('Rank', 'Rango')} ${rank.level} ${rankName(rank.level)}`),
      stat(labeled('flame', tr('Ships sunk', 'Barcos hundidos')), String(sinks)),
      stat(labeled('scan-eye', tr('Spy sinkings', 'Hundidos por espionaje')), String(scans)),
      stat(labeled('circle-check', tr('Survived', 'Sobrevivió')), survived ? tr('Yes', 'Sí') : tr('No', 'No')),
      stat(labeled('zap', tr('Streak', 'Racha')), tr(`${streak} ${streak === 1 ? 'day' : 'days'} · +${streakPercent(streak)}% XP`, `${streak} ${streak === 1 ? 'día' : 'días'} · +${streakPercent(streak)}% XP`)),
      el(
        'div',
        'xp',
        el('span', '', result ? `+${result.xp} XP` : tr('XP is awarded when the battle ends', 'La XP se otorga al terminar la batalla')),
        el('div', 'xp-bar', fill),
        el('small', '', next ? tr(`${totalXp} / ${next.minXp} XP to ${rankName(next.level)}`, `${totalXp} / ${next.minXp} XP para ${rankName(next.level)}`) : tr(`${totalXp} XP · max rank`, `${totalXp} XP · rango máximo`))
      )
    );

    if (result?.leveledUp) {
      const unlocked = [
        ...piecesUnlockedAt(result.level).map((piece) => unlockedName(piece.label)),
        ...SCENE_THEMES.filter((theme) => MAP_LEVEL[theme] === result.level).map(mapName),
      ];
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
  comment.addEventListener('click', () => void commentResult(state));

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
