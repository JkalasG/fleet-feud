// Pantalla 1: encuesta y elección de bando.
import { bonusForSide } from '../shared/bonus.ts';
import type { GameState } from '../shared/protocol.ts';
import type { Side } from '../shared/victory.ts';
import { el, formatTimeLeft } from './dom.ts';
import { langButton, tr } from './i18n.ts';
import { labeled, sideMark } from './icons.ts';

type PollOptions = {
  state: GameState;
  onJoin: (side: Side) => Promise<void>;
  /** Falso si no hay sesión de Reddit: se ve la encuesta, pero no se puede jugar. */
  canPlay: boolean;
  /** Abre el modo rápido contra bots. */
  onPractice: () => void;
};

export const renderPoll = ({ state, onJoin, canPlay, onPractice }: PollOptions): HTMLElement => {
  const { battle, now } = state;
  let selected: Side | null = null;

  const confirm = el('button', 'fire', tr('Pick a side', 'Elige un bando'));
  confirm.disabled = true;

  const card = (side: Side): HTMLButtonElement => {
    const isA = side === 'A';
    const count = isA ? battle.countA : battle.countB;
    const other = isA ? battle.countB : battle.countA;
    const bonus = bonusForSide(count, other);
    const name = isA ? battle.optionA : battle.optionB;
    const node = el(
      'button',
      `card ${isA ? 'a' : 'b'}`,
      el('span', 'symbol', isA ? battle.emojiA : battle.emojiB),
      el('span', 'name', sideMark(side), name),
      el('span', 'count', tr(`${count} ${count === 1 ? 'ship' : 'ships'}`, `${count} ${count === 1 ? 'barco' : 'barcos'}`))
    );
    if (bonus.shot !== 'single') {
      node.append(labeled('zap', tr('Underdog bonus', 'Bonus de menos votados'), 'pill underdog'));
    }
    return node;
  };

  const cardA = card('A');
  const cardB = card('B');
  cardA.disabled = !canPlay;
  cardB.disabled = !canPlay;

  const select = (side: Side): void => {
    selected = side;
    cardA.classList.toggle('selected', side === 'A');
    cardB.classList.toggle('selected', side === 'B');
    const name = side === 'A' ? battle.optionA : battle.optionB;
    confirm.replaceChildren(el('span', 'with-icon', tr(`Join ${name}`, `Unirme a ${name}`), sideMark(side, 'after')));
    confirm.className = `fire ${side === 'A' ? 'a' : 'b'}`;
    confirm.disabled = false;
  };
  cardA.addEventListener('click', () => select('A'));
  cardB.addEventListener('click', () => select('B'));

  confirm.addEventListener('click', async () => {
    if (!selected) return;
    confirm.disabled = true;
    try {
      await onJoin(selected);
    } finally {
      confirm.disabled = false;
    }
  });

  const solo = el('button', 'fire spy', labeled('zap', tr('Quick mode: 30 vs 30, no waiting', 'Modo rápido: 30 vs 30, sin esperas')));
  solo.addEventListener('click', onPractice);

  return el(
    'section',
    'poll',
    el(
      'div',
      'header',
      labeled('anchor', 'FLEET FEUD'),
      el('span', 'meta', tr(`Battle ${battle.day} · ${formatTimeLeft(battle.endsAt - now)} left`, `Batalla ${battle.day} · quedan ${formatTimeLeft(battle.endsAt - now)}`)),
      langButton()
    ),
    el('h2', 'question', battle.question),
    battle.suggestedBy ? el('p', 'hint', tr(`suggested by u/${battle.suggestedBy}`, `sugerida por u/${battle.suggestedBy}`)) : '',
    el('div', 'cards', cardA, cardB),
    confirm,
    el(
      'p',
      'hint',
      canPlay
        ? tr("Your ship joins the side you pick. You can't switch today.", 'Tu barco se une al bando que elijas. Hoy no puedes cambiar.')
        : tr('Log in to Reddit to play', 'Inicia sesión en Reddit para jugar')
    ),
    solo
  );
};
