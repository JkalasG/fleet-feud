// Vista previa en el feed. Tiene que ser ligera: solo texto, sin escena 3D.
import { requestExpandedMode } from '@devvit/web/client';
import { getState } from './api.ts';
import { el } from './dom.ts';
import { tr } from './i18n.ts';
import { labeled, sideMark } from './icons.ts';
import { posterArt } from './poster.ts';
import type { GameState } from '../shared/protocol.ts';

const root = document.getElementById('root');

const share = (a: number, b: number): number => (a + b === 0 ? 50 : (a / (a + b)) * 100);

const render = (state: GameState): void => {
  if (!root) return;
  const { battle, me } = state;
  const closed = battle.status === 'closed';
  const bar = el('div', 'bar', el('div', 'a'), el('div', 'b'));
  const [barA, barB] = bar.children;
  if (barA instanceof HTMLElement) barA.style.width = `${share(battle.countA, battle.countB)}%`;
  if (barB instanceof HTMLElement) barB.style.width = `${100 - share(battle.countA, battle.countB)}%`;

  // Aviso para quien ya juega: te han localizado, o cuánto falta para el siguiente disparo.
  let note: HTMLElement | null = null;
  if (closed) {
    const won = (name: string): HTMLElement => labeled('trophy', tr(name + ' won', 'Ganó ' + name));
    note =
      battle.winner === 'draw'
        ? labeled('handshake', tr('Draw', 'Empate'))
        : battle.winner === 'A'
          ? won(battle.optionA)
          : battle.winner === 'B'
            ? won(battle.optionB)
            : null;
  } else if (me?.alive && me.spottedAt !== null) {
    note = labeled('triangle-alert', tr("You've been spotted!", '¡Te han localizado!'));
  } else if (me) {
    const minutes = Math.max(1, Math.ceil((me.nextActionAt - state.now) / 60000));
    note = me.actionReady
      ? me.alive
        ? labeled('crosshair', tr('Ready to fire!', '¡Listo para disparar!'))
        : labeled('scan-eye', tr('Ready to scan!', '¡Listo para escanear!'))
      : labeled('timer', tr('Next ' + (me.alive ? 'shot' : 'scan') + ' in ' + minutes + ' min', 'Próximo ' + (me.alive ? 'disparo' : 'escaneo') + ' en ' + minutes + ' min'));
  } else {
    note = labeled('zap', tr('Quick mode inside: no waiting', 'Dentro hay modo rápido: sin esperas'));
  }

  const button = el(
    'button',
    '',
    closed
      ? tr('Result & quick mode', 'Resultado y modo rápido')
      : labeled('anchor', me ? tr('BACK TO BATTLE', 'VOLVER A LA BATALLA') : tr('PICK A SIDE', 'ELIGE UN BANDO'))
  );
  button.addEventListener('click', (event) => requestExpandedMode(event, 'game'));

  root.replaceChildren(
    el('h1', 'brand', labeled('anchor', 'FLEET FEUD')),
    posterArt(battle),
    el('p', 'question', battle.question),
    el(
      'div',
      'versus',
      el('span', 'a', sideMark('A'), `${battle.optionA} ${battle.countA}`),
      el('span', 'b', `${battle.optionB} ${battle.countB}`, sideMark('B', 'after'))
    ),
    bar,
    el(
      'p',
      'sunk',
      closed
        ? tr(`Final: ${battle.optionA} ${battle.percentA}% · ${battle.optionB} ${battle.percentB}% sunk`, `Final: ${battle.optionA} ${battle.percentA}% · ${battle.optionB} ${battle.percentB}% hundido`)
        : labeled('flame', tr(`${battle.optionA} ${battle.percentA}% sunk · ${battle.optionB} ${battle.percentB}% sunk`, `${battle.optionA} ${battle.percentA}% hundido · ${battle.optionB} ${battle.percentB}% hundido`))
    ),
    note ? el('p', 'note', note) : '',
    button
  );
};

const openGame = (event: MouseEvent): void => requestExpandedMode(event, 'game');

const start = async (): Promise<void> => {
  // El botón de la portada básica funciona desde el primer momento, aunque el estado tarde o falle.
  document.getElementById('play')?.addEventListener('click', openGame);
  try {
    const { state } = await getState();
    if (state) render(state);
  } catch (error) {
    console.error('No se pudo cargar el estado', error);
  }
};

void start();
