// Tarjeta de fin de sesión: al gastar el último disparo, un resumen de lo hecho y qué hacer ahora.
import { captainHeader } from './captain.ts';
import { el, formatClock } from './dom.ts';
import { rankName, tr } from './i18n.ts';
import { icon, labeled, sideMark } from './icons.ts';
import { showLeaderboard } from './leaderboard.ts';
import { commentResult } from './share.ts';
import { rankForXp, streakPercent } from '../shared/progression.ts';
import type { GameState } from '../shared/protocol.ts';

const tile = (value: string, label: string): HTMLElement =>
  el('div', 'session-tile', el('strong', '', value), el('span', '', label));

/** Cómo va tu bando frente al rival, en una frase. */
const standing = (mine: number, theirs: number): string => {
  const gap = mine - theirs;
  if (gap > 0) return tr(`Your fleet leads by ${gap} ${gap === 1 ? 'point' : 'points'}`, `Tu flota va ganando por ${gap} ${gap === 1 ? 'punto' : 'puntos'}`);
  if (gap < 0) return tr(`Your fleet trails by ${-gap} ${gap === -1 ? 'point' : 'points'}. Keep firing!`, `Tu flota va perdiendo por ${-gap} ${gap === -1 ? 'punto' : 'puntos'}. ¡Sigue disparando!`);
  return tr('Dead even. Every shot counts!', 'Empate total. ¡Cada disparo cuenta!');
};

export const showSession = (state: GameState): void => {
  const { battle, me, ship, enemy } = state;
  if (!me) return;
  const offset = state.now - Date.now();

  const fired = (enemy?.shots ?? []).filter((shot) => shot.by === me.username);
  const hits = fired.filter((shot) => shot.result === 'hit').length;
  const sunk = me.sinks + me.spySinks;
  const mine = me.side === 'A' ? battle.percentA : battle.percentB;
  const theirs = me.side === 'A' ? battle.percentB : battle.percentA;
  const rival = me.side === 'A' ? 'B' : 'A';
  const mineName = me.side === 'A' ? battle.optionA : battle.optionB;
  const rivalName = me.side === 'A' ? battle.optionB : battle.optionA;
  const streak = ship?.streakToday ?? ship?.streak ?? 0;
  const rank = rankForXp(ship?.xp ?? 0);

  const clock = el('span', '');
  const next = el('p', 'session-next', icon('timer'), clock);
  const paintClock = (): void => {
    const left = me.nextActionAt - (Date.now() + offset);
    clock.textContent =
      left > 0
        ? tr(`Next shot in ${formatClock(left)}`, `Próximo disparo en ${formatClock(left)}`)
        : tr('A shot is ready. Back to the battle!', 'Tienes un disparo listo. ¡A la batalla!');
  };
  paintClock();

  const comment = el('button', 'fire a', labeled('message-circle', tr('Comment your result', 'Comenta tu resultado')));
  comment.addEventListener('click', () => void commentResult(state));
  const board = el('button', 'secondary', labeled('trophy', tr('See leaderboard', 'Ver clasificación')));
  board.addEventListener('click', () => showLeaderboard(state));
  const close = el('button', 'secondary', tr('Back to the battle', 'Volver a la batalla'));

  const card = el(
    'div',
    'modal-card session',
    captainHeader(me.username, `${ship?.name ?? me.shipName} · ${tr('Rank', 'Rango')} ${rank.level} ${rankName(rank.level)}`),
    el('h2', '', labeled('crosshair', tr('Volley complete!', '¡Andanada completa!'))),
    el(
      'div',
      'session-stats',
      tile(String(me.damageDealt), tr('damage', 'daño')),
      tile(`${hits}/${fired.length}`, tr('hits', 'impactos')),
      tile(String(sunk), tr('ships sunk', 'hundidos'))
    ),
    el(
      'div',
      'versus-line',
      el('span', me.side === 'A' ? 'a' : 'b', sideMark(me.side), `${mineName} ${mine}%`),
      el('span', '', tr('vs', 'vs')),
      el('span', rival === 'A' ? 'a' : 'b', `${theirs}% ${rivalName}`, sideMark(rival, 'after'))
    ),
    el('p', 'session-standing', standing(mine, theirs)),
    el(
      'p',
      'session-streak',
      labeled(
        'zap',
        streak > 1
          ? tr(`${streak}-day streak · +${streakPercent(streak)}% XP`, `Racha de ${streak} días · +${streakPercent(streak)}% XP`)
          : tr('Come back tomorrow for +20% XP', 'Vuelve mañana y gana +20% XP')
      )
    ),
    next,
    comment,
    board,
    close
  );

  const overlay = el('div', 'modal', card);
  const timer = setInterval(() => {
    if (!overlay.isConnected) {
      clearInterval(timer);
      return;
    }
    paintClock();
  }, 1000);
  close.addEventListener('click', () => {
    clearInterval(timer);
    overlay.remove();
  });
  document.body.append(overlay);
};
