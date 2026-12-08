// Pantallas 3 y 4: batalla con el mar enemigo y "Mi mar" (con mover el barco) a la vez, más el modo espía.
// Los dos mares van juntos en un solo mapa (3D o 2D), separados por una línea: de lado, o uno sobre otro en pantallas verticales.
import { context, navigateTo } from '@devvit/web/client';
import { errorText, move, shoot, spy } from './api.ts';
import type { ActionApi, PracticeSession } from './practice.ts';
import { el, formatClock, formatTimeLeft, toast } from './dom.ts';
import { langButton, tr } from './i18n.ts';
import { icon, labeled, sideMark } from './icons.ts';
import { hint, showRules } from './hints.ts';
import { showLeaderboard } from './leaderboard.ts';
import { mapName, showMapPicker } from './mapPicker.ts';
import { isMapUnlocked, mapOfDay, playerMap, readMapChoice, saveMapChoice, type MapProgress } from './maps.ts';
import { showResults } from './results.ts';
import { createSea } from './sea.ts';
import { showSession } from './session.ts';
import { DEFAULT_THEME, emptyBoard, type BoardData, type Duel, type SceneTheme } from './seaView.ts';
import { createThermometer } from './thermometer.ts';
import type { GameState, MeView, ShootResponse, ShotView } from '../shared/protocol.ts';
import { areaCells, cellKey, cellLabel, type Cell } from '../shared/sea.ts';
import { rankForXp } from '../shared/progression.ts';
import { SHOT_RECHARGE_MS } from '../shared/rules.ts';
import { TEAM_SIZE } from '../shared/practice.ts';
import type { Side } from '../shared/victory.ts';

type PlayOptions = {
  initial: GameState;
  /** El estado ha cambiado por una acción del jugador. */
  onState: (state: GameState) => void;
  onEdit: () => void;
  /** Pide el estado al servidor (por ejemplo, al terminar la cuenta atrás). */
  onRefresh: () => Promise<void>;
  /** Acciones alternativas (modo práctica). Sin esto se usa el servidor. */
  api?: ActionApi;
  /** Presente solo en el modo rápido. `onNormal` vuelve a la batalla real, con sus límites. */
  practice?: { session: PracticeSession; onRestart: () => void; onNormal: () => void };
  /** Si se da, la batalla real ofrece abrir el modo rápido. */
  onPractice?: () => void;
};

export type Play = {
  element: HTMLElement;
  update: (state: GameState) => void;
  dispose: () => void;
};

/** Impacto que hundió el barco (restos en llamas). Si el servidor no indica la vida, se toma por hundido. */
const isWreck = (shot: ShotView): boolean => shot.result === 'hit' && (shot.hp ?? 0) === 0;
/** Impacto que solo dañó al barco: sigue a flote y se puede volver a disparar. */
const isDamaged = (shot: ShotView): boolean => shot.result === 'hit' && (shot.hp ?? 0) > 0;

/** Color de la barra de vida según lo que queda. */
const hpColor = (fraction: number): string => (fraction > 0.6 ? '#3ddc97' : fraction > 0.3 ? '#ffd23f' : '#ff4d4d');

/** Texto del impacto para el modo 2D: el daño, o cuántos barcos se tocaron. */
const hitText = (cells: ShootResponse['cells']): string => {
  const hits = cells.filter((c) => c.result === 'hit');
  const damage = hits[0]?.damage ?? 0;
  return hits.length > 1
    ? tr(`${hits.length} hits · -${damage} HP each`, `${hits.length} impactos · -${damage} HP cada uno`)
    : tr(`Hit! -${damage} HP`, `¡Impacto! -${damage} HP`);
};

const seenOnce = (key: string): boolean => {
  try {
    const name = `fleet-feud:seen:${key}`;
    if (localStorage.getItem(name)) return false;
    localStorage.setItem(name, '1');
    return true;
  } catch {
    return true;
  }
};

const SPY_TEXT = (): string =>
  tr(
    "You're now a SPY. Every hour, scan an area of the enemy sea to reveal their ships to your team.",
    'Ahora eres ESPÍA. Cada hora, escanea una zona del mar enemigo para mostrar sus barcos a tu equipo.'
  );

const postLink = (postId: string): string => `https://www.reddit.com/comments/${postId.replace('t3_', '')}`;

const clockTime = (at: number): string =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Aviso con botón OK. Al cerrarlo lanza el evento "dismiss", para encadenar otra tarjeta detrás. */
const modal = (...content: (HTMLElement | string)[]): HTMLElement => {
  const close = el('button', '', 'OK');
  const card = el('div', 'modal-card', ...content, close);
  const overlay = el('div', 'modal', card);
  close.addEventListener('click', () => {
    overlay.remove();
    overlay.dispatchEvent(new Event('dismiss'));
  });
  document.body.append(overlay);
  return overlay;
};

/** Mapa del modo rápido: empieza en el de lava y recuerda el cambio mientras el juego siga abierto. */
let quickMap: SceneTheme = DEFAULT_THEME;

export const createPlay = ({ initial, onState, onEdit, onRefresh, api, practice, onPractice }: PlayOptions): Play => {
  const act: ActionApi = api ?? { shoot, spy, move };
  const spyText = (): string =>
    practice
      ? tr(
          "You're now a SPY. Scan areas of the enemy sea as often as you like to reveal their ships to your team.",
          'Ahora eres ESPÍA. Escanea zonas del mar enemigo todas las veces que quieras para mostrar sus barcos a tu equipo.'
        )
      : SPY_TEXT();
  let state = initial;
  let offset = initial.now - Date.now();
  let moveMode = false;
  /** Casilla apuntada en el mar enemigo. */
  let selected: Cell | null = null;
  /** Casilla elegida en "Mi mar" como destino al mover el barco. */
  let moveTarget: Cell | null = null;
  let busy = false;
  let refreshing = false;
  let known = new Set(initial.enemy?.shots.filter(isWreck).map(cellKey) ?? []);
  let lastTeamToast = 0;
  let pendingTeam = 0;
  let teamTimer: ReturnType<typeof setTimeout> | undefined;

  // Un solo mapa con los dos mares: el enemigo (donde se apunta) y el propio (donde se mueve el barco).
  const progress = (): MapProgress => ({
    level: rankForXp(state.ship?.xp ?? 0).level,
    played: state.ship?.played ?? 0,
    damageToday: state.me?.damageDealt ?? 0,
  });
  const sea = createSea(
    (board, cell) => (board === 'enemy' ? selectEnemy(cell) : selectMine(cell)),
    practice ? quickMap : playerMap(initial.battle.day, readMapChoice(), progress())
  );
  // El indicador corre mientras apuntas y se para en el número que marque al pulsar Disparar.
  const thermo = createThermometer();

  const header = el('div', 'topbar');
  const hud = el('div', 'toolbar hud');
  const banner = el('button', 'banner');
  banner.hidden = true;
  const seas = el('div', 'seas', sea.element, thermo.element);
  // Debajo de cada mar, su panel: el disparo bajo el enemigo y el barco bajo el propio.
  const firePanel = el('div', 'actions fire-panel');
  const shipPanel = el('div', 'actions ship-panel');
  const arena = el('div', 'arena', seas, firePanel, shipPanel);
  const root = el('section', 'battle', header, banner, hud, arena);

  const sizes = (): { mine: number; enemy: number } => {
    const { battle, me } = state;
    return me?.side === 'B'
      ? { mine: battle.sizeB, enemy: battle.sizeA }
      : { mine: battle.sizeA, enemy: battle.sizeB };
  };

  const now = (): number => Date.now() + offset;

  // ---- Datos de cada mar ----
  const enemyData = (): BoardData | null => {
    const { me, enemy, ship } = state;
    if (!me) return null;
    const area = selected ? areaCells(selected, me.alive ? me.shotShape : me.spyShape, sizes().enemy) : [];
    return {
      ...emptyBoard(sizes().enemy, me.side),
      title: tr('ENEMY', 'ENEMIGO'),
      hits: enemy?.shots.filter(isWreck) ?? [],
      damaged: (enemy?.shots ?? []).filter(isDamaged).map((s) => ({ x: s.x, y: s.y, hp: s.hp ?? 0 })),
      waters: enemy?.shots.filter((s) => s.result === 'water') ?? [],
      spotted: enemy?.spotted ?? [],
      scanned: enemy?.scanned ?? [],
      // Tu barco dispara desde delante del tablero enemigo, en la columna que corresponde a su posición.
      gunner: me.alive ? Math.min(sizes().enemy - 1, Math.floor((me.cell.x * sizes().enemy) / sizes().mine)) : null,
      mineColor: ship?.look.color ?? 'blue',
      selected,
      preview: area,
    };
  };

  const mineData = (): BoardData | null => {
    const { me, mine, ship } = state;
    if (!me) return null;
    const side = me.side;
    const incoming = mine?.shots ?? [];
    const allies = mine?.allies ?? [];
    const blocked: Cell[] = moveMode ? [...incoming, ...allies, me.cell] : [];
    return {
      ...emptyBoard(sizes().mine, side),
      title: tr('ALLY', 'ALIADO'),
      hits: incoming.filter(isWreck),
      waters: incoming.filter((s) => s.result === 'water'),
      allies,
      mine: me.cell,
      mineHp: me.alive ? me.hp : 0,
      mineColor: ship?.look.color ?? 'blue',
      mineSpotted: me.spottedAt !== null,
      fog: false,
      dim: blocked,
      selected: moveMode ? moveTarget : null,
      preview: moveMode && moveTarget ? [moveTarget] : [],
    };
  };

  const redraw = (): void => {
    const enemy = enemyData();
    const own = mineData();
    if (!enemy || !own) return;
    const duel: Duel = { enemy, mine: own };
    sea.draw(duel);
  };

  // ---- Barra superior y aviso de "te han localizado" ----
  const renderHeader = (): void => {
    const { battle, me } = state;
    const open = battle.status === 'open';
    const mineFirst = me?.side !== 'B';
    type Team = { side: Side; name: string; percent: number; cls: string };
    const teamA: Team = { side: 'A', name: battle.optionA, percent: battle.percentA, cls: 'a' };
    const teamB: Team = { side: 'B', name: battle.optionB, percent: battle.percentB, cls: 'b' };
    const left = mineFirst ? teamA : teamB;
    const right = mineFirst ? teamB : teamA;
    // Cada bando: nombre, porcentaje grande y una barra que se llena (la de la derecha crece hacia la izquierda).
    const score = (s: Team, place: 'left' | 'right'): HTMLElement => {
      const fill = el('i', 'score-fill');
      fill.style.width = `${Math.max(3, Math.min(100, s.percent))}%`;
      return el(
        'div',
        `score ${s.cls} ${place}`,
        el('div', 'score-row', el('span', 'score-name', sideMark(s.side), s.name), el('strong', 'score-pct', `${s.percent}%`)),
        el('div', 'score-bar', fill)
      );
    };
    const help = el('button', 'mode-toggle secondary', icon('info'));
    help.setAttribute('aria-label', tr('Help', 'Ayuda'));
    help.addEventListener('click', showRules);
    const board = practice
      ? el('button', 'mode-toggle secondary', labeled('sailboat', tr('Normal', 'Normal')))
      : el('button', 'mode-toggle secondary', icon('trophy'));
    board.setAttribute('aria-label', practice ? tr('Play as a normal player', 'Entrar como jugador normal') : tr('Leaderboard', 'Clasificación'));
    board.addEventListener('click', () => (practice ? practice.onNormal() : showLeaderboard(state)));
    const quick = el('button', 'mode-toggle secondary', icon('zap'));
    quick.setAttribute('aria-label', tr('Quick mode', 'Modo rápido'));
    quick.addEventListener('click', () => onPractice?.());
    const mode = sea.mode();
    const toggle = el('button', 'mode-toggle secondary', mode === '3d' ? '2D' : '3D');
    toggle.addEventListener('click', async () => {
      await sea.setMode(mode === '3d' ? '2d' : '3d');
    });
    // Cambiar el diseño del mapa solo tiene sentido en 3D.
    const maps = el('button', 'mode-toggle secondary', icon('map'));
    maps.setAttribute('aria-label', tr('Change map', 'Cambiar mapa'));
    maps.addEventListener('click', () => {
      const today = practice ? null : mapOfDay(state.battle.day);
      showMapPicker({
        current: sea.theme(),
        today,
        isUnlocked: (theme) => practice !== undefined || isMapUnlocked(theme, progress()),
        onPick: (theme) => {
          sea.setTheme(theme);
          if (practice) quickMap = theme;
          else saveMapChoice(theme === today ? null : theme);
        },
      });
    });
    header.replaceChildren(el('div', 'scoreboard', score(left, 'left'), el('span', 'vs', 'VS'), score(right, 'right')));
    hud.replaceChildren(
      el(
        'span',
        'meta',
        practice
          ? labeled('zap', tr('QUICK · ∞', 'RÁPIDO · ∞'))
          : open
            ? labeled('hourglass', tr(`${formatTimeLeft(battle.endsAt - now())} left`, `quedan ${formatTimeLeft(battle.endsAt - now())}`))
            : labeled('lock', tr('closed', 'cerrada'))
      ),
      el('span', 'spacer'),
      me && !me.alive ? labeled('scan-eye', tr('SPY', 'ESPÍA'), 'pill') : '',
      onPractice ? quick : '',
      mode === '3d' ? maps : '',
      toggle,
      board,
      langButton(),
      help
    );
  };
  const onModeChange = (): void => {
    renderHeader();
    redraw();
  };
  sea.onModeChange(onModeChange);

  const renderBanner = (): void => {
    const { me } = state;
    const spotted = me?.alive && me.spottedAt !== null && state.battle.status === 'open';
    banner.hidden = !spotted;
    if (!spotted || !me || me.spottedAt === null) return;
    banner.replaceChildren(
      labeled(
        'triangle-alert',
        me.canMove
          ? practice
            ? tr('The ghosts found you! Tap here to move your ship →', '¡Los fantasmas te encontraron! Toca aquí para mover tu barco →')
            : tr(`You've been spotted at ${clockTime(me.spottedAt)}! Move →`, `¡Te han localizado a las ${clockTime(me.spottedAt)}! Muévete →`)
          : tr(`You've been spotted. No moves left — good luck, captain.`, `Te han localizado. No te quedan movimientos: suerte, capitán.`)
      )
    );
  };
  const startMove = (): void => {
    if (!state.me?.canMove) return;
    moveMode = true;
    moveTarget = null;
    redraw();
    renderPanel();
  };
  banner.addEventListener('click', startMove);

  /** Recomendación al recibir un impacto en el modo rápido. */
  const moveAdvice = (damage: number): void => {
    const go = el('button', 'fire a', labeled('navigation', tr('Move my ship', 'Mover mi barco')));
    const stay = el('button', 'secondary', tr('Stay and keep firing', 'Quedarme y seguir disparando'));
    const overlay = el(
      'div',
      'modal',
      el(
        'div',
        'modal-card',
        el('h3', '', labeled('triangle-alert', tr(`Your ship was hit! −${damage} HP`, `¡Le dieron a tu barco! −${damage} HP`))),
        el('p', '', tr('You can move your ship: the ghosts lose track of you.', 'Puedes mover tu barco: los fantasmas te pierden de vista.')),
        go,
        stay
      )
    );
    go.addEventListener('click', () => {
      overlay.remove();
      startMove();
    });
    stay.addEventListener('click', () => overlay.remove());
    document.body.append(overlay);
  };

  /** Anima el fuego enemigo y devuelve el daño que recibió tu barco (0 si no le dieron). */
  const playIncoming = async (incoming: ShootResponse['incoming']): Promise<number> => {
    if (!incoming || incoming.length === 0) return 0;
    await sea.play({ kind: 'incoming', cells: incoming });
    const damage = incoming.find((shot) => shot.onYou)?.damage ?? 0;
    if (damage > 0) navigator.vibrate?.(120);
    return damage;
  };

  // ---- Panel inferior ----
  const actionButton = el('button', 'fire');
  const status = el('p', 'status');

  /** Dos tarjetas sobre el botón de disparo: la vida de tu barco y tus disparos guardados. */
  const fireStats = el('div', 'fire-stats');

  /** Vida de tu barco: corazón del color de la vida, puntos y barra. */
  const hpStat = (me: MeView): HTMLElement => {
    const fraction = Math.max(0, Math.min(1, me.hp / me.maxHp));
    const color = hpColor(fraction);
    const heart = icon('heart', 'vital-heart');
    heart.style.color = color;
    const fill = el('i', 'hp-fill');
    fill.style.setProperty('--hp', String(fraction));
    fill.style.setProperty('--hp-color', color);
    return el(
      'div',
      'vital vital-hp',
      el(
        'div',
        'vital-main',
        heart,
        el('div', 'vital-line', el('strong', 'vital-num', `${me.hp}/${me.maxHp}`), el('span', 'vital-label', tr('HP', 'vida')))
      ),
      el('span', 'hp-bar', fill)
    );
  };

  /** Tus disparos: un proyectil por cada uno (cargado, vacío o recargándose) y lo que falta para el siguiente. */
  const shotsStat = (me: MeView): HTMLElement => {
    const recharging = !practice && me.shots < me.maxShots;
    const left = Math.max(0, Math.min(1, (me.nextActionAt - now()) / SHOT_RECHARGE_MS));
    const balls = Array.from({ length: me.maxShots }, (_, index) => {
      if (index < me.shots) return el('i', 'shot-ball on');
      if (recharging && index === me.shots) {
        // El hueco que se está recargando va llenando su anillo hasta que llegue el proyectil.
        const ball = el('i', 'shot-ball charging');
        ball.style.setProperty('--charge', String(1 - left));
        return ball;
      }
      return el('i', 'shot-ball');
    });
    const clock = formatClock(me.nextActionAt - now());
    return el(
      'div',
      'vital vital-shots',
      el('span', 'shot-balls', ...balls),
      el(
        'div',
        'vital-text',
        el('div', 'vital-line', el('strong', 'vital-num', practice ? '∞' : `${me.shots}/${me.maxShots}`), el('span', 'vital-label', tr('shots', 'disparos'))),
        ...(recharging ? [el('span', 'vital-sub', labeled('timer', tr(`+1 in ${clock}`, `+1 en ${clock}`)))] : [])
      )
    );
  };

  const quickButton = (text: string, style: string): HTMLButtonElement => {
    const button = el('button', style, labeled('zap', text));
    button.addEventListener('click', () => onPractice?.());
    return button;
  };
  // Mientras esperas la recarga puedes seguir jugando en el modo rápido.
  const quickWait = quickButton(tr('Quick mode while you wait', 'Modo rápido mientras esperas'), 'secondary');

  const renderEnemyPanel = (): void => {
    const { me, battle } = state;
    if (battle.status === 'closed' || !me) {
      if (!busy) thermo.setRunning(false);
      thermo.element.hidden = true;
      const results = el('button', 'fire', labeled('trophy', tr('See results', 'Ver resultados')));
      results.addEventListener('click', openResults);
      const extra: HTMLElement[] = [];
      const todayPostId = state.todayPostId;
      if (!practice && todayPostId) {
        const today = el('button', 'fire a', labeled('sailboat', tr("Play today's battle", 'Jugar la batalla de hoy')));
        today.addEventListener('click', () => navigateTo(postLink(todayPostId)));
        extra.push(today);
      }
      if (!practice && onPractice) {
        extra.push(quickButton(tr(`Quick mode: ${TEAM_SIZE} vs ${TEAM_SIZE}`, `Modo rápido: ${TEAM_SIZE} vs ${TEAM_SIZE}`), 'fire spy'));
      }
      firePanel.replaceChildren(results, ...extra);
      return;
    }
    const rivals = me.side === 'A' ? battle.countB : battle.countA;
    if (rivals === 0) {
      if (!busy) thermo.setRunning(false);
      thermo.element.hidden = true;
      const share = el('button', 'secondary', labeled('link', tr('Share this post', 'Compartir este post')));
      share.addEventListener('click', async () => {
        const url = context.postId
          ? `https://www.reddit.com/comments/${context.postId.replace('t3_', '')}`
          : '';
        try {
          await navigator.clipboard.writeText(url);
          toast(tr('Link copied! Invite a friend', '¡Enlace copiado! Invita a un amigo'), 'ship');
        } catch {
          toast(url || tr('Copy the link from the address bar', 'Copia el enlace de la barra de direcciones'));
        }
      });
      const solo = quickButton(tr(`Quick mode: ${TEAM_SIZE} vs ${TEAM_SIZE}`, `Modo rápido: ${TEAM_SIZE} vs ${TEAM_SIZE}`), 'fire spy');
      firePanel.replaceChildren(
        el('p', 'status', tr('Waiting for the other side… Invite a friend!', 'Esperando al otro bando… ¡Invita a un amigo!')),
        share,
        ...(onPractice ? [solo] : [])
      );
      return;
    }
    const spying = !me.alive;
    quickWait.hidden = !onPractice || me.actionReady;
    const shape = spying ? me.spyShape : me.shotShape;
    const cells = selected ? areaCells(selected, shape, sizes().enemy).length : 0;
    const target = selected ? cellLabel(selected) : '';
    actionButton.className = `fire ${spying ? 'spy' : me.side === 'A' ? 'a' : 'b'}`;
    if (busy) {
      actionButton.disabled = true;
      actionButton.textContent = '…';
    } else if (!me.actionReady) {
      actionButton.disabled = true;
      const clock = formatClock(me.nextActionAt - now());
      actionButton.replaceChildren(labeled('timer', tr(`Next ${spying ? 'scan' : 'shot'} in ${clock}`, `Próximo ${spying ? 'escaneo' : 'disparo'} en ${clock}`)));
    } else if (!selected) {
      actionButton.disabled = true;
      actionButton.replaceChildren(
        spying
          ? labeled('scan-eye', tr('Tap a square to scan', 'Toca una casilla para escanear'))
          : labeled('crosshair', tr('Tap a square to aim', 'Toca una casilla para apuntar'))
      );
    } else {
      actionButton.disabled = false;
      const extra = cells > 1 ? tr(` · ${cells} cells`, ` · ${cells} casillas`) : '';
      actionButton.replaceChildren(
        spying
          ? labeled('scan-eye', tr(`SCAN AROUND ${target}`, `ESCANEAR ${target}`))
          : labeled('crosshair', tr(`FIRE AT ${target}${extra}`, `DISPARAR A ${target}${extra}`))
      );
    }

    if (spying) {
      // Los espías no apuntan con termómetro: escanean una zona.
      if (!busy) thermo.setRunning(false);
      thermo.element.hidden = true;
      status.className = 'status';
      status.replaceChildren();
      firePanel.replaceChildren(status, quickWait, actionButton);
      return;
    }
    // Con el barco a flote: el termómetro (en el borde izquierdo del mar) corre mientras hay una casilla apuntada y
    // disparos; al pulsar Disparar se queda parado hasta que acabe la jugada. Aquí, los disparos guardados y el botón.
    thermo.element.hidden = false;
    if (!busy) thermo.setRunning(me.actionReady && selected !== null);
    fireStats.replaceChildren(hpStat(me), shotsStat(me));
    // El botón no se saca del panel en cada cuenta atrás: así no se pierde un toque que esté en curso.
    if (firePanel.firstChild !== fireStats || firePanel.lastChild !== actionButton) {
      firePanel.replaceChildren(fireStats, quickWait, actionButton);
    }
  };

  const renderMinePanel = (): void => {
    const { me, ship } = state;
    if (!me) {
      shipPanel.replaceChildren();
      return;
    }
    const rank = rankForXp(ship?.xp ?? 0);
    let condition = labeled('sailboat', tr(`Afloat at ${cellLabel(me.cell)}`, `A flote en ${cellLabel(me.cell)}`));
    let danger = false;
    if (!me.alive) condition = labeled('skull', tr(`Sunk — you're now a spy`, `Hundido: ahora eres espía`));
    else if (me.spottedAt !== null) {
      condition = practice
        ? labeled('triangle-alert', tr('Under fire: move now!', 'Bajo fuego: ¡muévete ya!'))
        : labeled('triangle-alert', tr(`Spotted at ${clockTime(me.spottedAt)} — move now!`, `Localizado a las ${clockTime(me.spottedAt)}: ¡muévete ya!`));
      danger = true;
    }
    const moveButton = el('button', 'fire a');
    const open = state.battle.status === 'open';
    if (moveMode) {
      const limit = practice ? '' : tr(' (1 left today)', ' (1 restante hoy)');
      moveButton.textContent = moveTarget ? tr(`Move to ${cellLabel(moveTarget)}`, `Mover a ${cellLabel(moveTarget)}`) + limit : tr('Tap a free square', 'Toca una casilla libre');
      moveButton.disabled = !moveTarget || busy;
    } else {
      moveButton.replaceChildren(
        labeled('navigation', me.canMove ? tr('MOVE SHIP', 'MOVER BARCO') : tr('No moves left today', 'Sin movimientos hoy'))
      );
      moveButton.disabled = !me.canMove || !open;
    }
    moveButton.addEventListener('click', moveClick);
    const edit = el('button', 'secondary', moveMode ? tr('Cancel', 'Cancelar') : labeled('pencil', tr('Edit', 'Editar')));
    edit.addEventListener('click', () => {
      if (moveMode) {
        moveMode = false;
        moveTarget = null;
        redraw();
        renderPanel();
      } else {
        onEdit();
      }
    });
    const moves = practice
      ? tr(`Unlimited moves · Sunk: ${me.sinks + me.spySinks} · Damage: ${me.damageDealt}`, `Movimientos ilimitados · Hundidos: ${me.sinks + me.spySinks} · Daño: ${me.damageDealt}`)
      : tr(`Moves left today: ${me.canMove ? 1 : 0} · Sunk: ${me.sinks + me.spySinks} · Damage: ${me.damageDealt}`, `Movimientos hoy: ${me.canMove ? 1 : 0} · Hundidos: ${me.sinks + me.spySinks} · Daño: ${me.damageDealt}`);
    shipPanel.replaceChildren(
      el(
        'div',
        'ship-card',
        el('strong', '', labeled('anchor', `${ship?.name ?? me.shipName} · ${tr('Rank', 'Rango')} ${rank.level}`)),
        el('span', danger ? 'danger' : '', condition),
        el('span', 'moves', moves),
        el('div', 'row', moveButton, edit)
      )
    );
  };

  function renderPanel(): void {
    renderEnemyPanel();
    renderMinePanel();
  }

  // ---- Selección en los mares ----
  function selectEnemy(cell: Cell): void {
    if (busy || !state.me) return;
    selected = cell;
    redraw();
    renderPanel();
  }

  // En "Mi mar" solo se elige casilla al mover el barco.
  function selectMine(cell: Cell): void {
    if (busy || !state.me || !moveMode) return;
    const blocked = new Set([...(state.mine?.shots ?? []), ...(state.mine?.allies ?? []), state.me.cell].map(cellKey));
    if (blocked.has(cellKey(cell))) {
      toast(tr("That square isn't free", 'Esa casilla no está libre'));
      return;
    }
    moveTarget = cell;
    redraw();
    renderPanel();
  }

  // ---- Acciones ----
  const apply = (next: GameState): void => {
    const wasAlive = state.me?.alive;
    offset = next.now - Date.now();
    state = next;
    if (wasAlive && next.me && !next.me.alive && next.battle.status === 'open') {
      selected = null;
      moveMode = false;
      moveTarget = null;
      setTimeout(sunkModal, 400);
    }
    onState(next);
    render();
  };

  const sunkModal = (): void => {
    modal(el('h3', '', labeled('skull', tr('Your ship was sunk', 'Tu barco fue hundido'))), el('p', '', spyText()));
  };

  // Resultados: los reales, o el resumen de la práctica.
  const openResults = (): void => {
    if (!practice) {
      showResults(state);
      return;
    }
    const summary = practice.session.summary();
    const won = summary.outcome === 'A';
    const again = el('button', 'fire a', labeled('rotate-ccw', tr('Play again', 'Jugar otra vez')));
    const back = el('button', 'secondary', labeled('sailboat', tr('Play as a normal player', 'Entrar como jugador normal')));
    const card = el(
      'div',
      'modal-card results',
      el('h2', '', won ? labeled('trophy', tr('VICTORY!', '¡VICTORIA!')) : labeled('anchor', tr('DEFEAT', 'DERROTA'))),
      el('p', 'hint', tr('Quick mode: no XP, rank or leaderboard.', 'Modo rápido: sin XP, rango ni clasificación.')),
      el('div', 'stat', el('span', '', labeled('flame', tr('Ghosts you sank', 'Fantasmas que hundiste'))), el('strong', '', String(summary.yourSinks))),
      el('div', 'stat', el('span', '', labeled('handshake', tr('Sunk by your allies', 'Hundidos por tus aliados'))), el('strong', '', String(summary.teamSinks))),
      el('div', 'stat', el('span', '', labeled('anchor', tr('Your fleet lost', 'Barcos perdidos'))), el('strong', '', `${summary.mineSunk}/${TEAM_SIZE}`)),
      again,
      back
    );
    const overlay = el('div', 'modal', card);
    again.addEventListener('click', () => {
      overlay.remove();
      practice.onRestart();
    });
    back.addEventListener('click', () => {
      overlay.remove();
      practice.onNormal();
    });
    document.body.append(overlay);
  };

  const showSunk = (username: string, shipName: string): HTMLElement => {
    const brag = el('button', 'secondary', tr('Brag in comments', 'Presumir en comentarios'));
    brag.addEventListener('click', () => {
      if (context.postId) navigateTo(`https://www.reddit.com/comments/${context.postId.replace('t3_', '')}`);
    });
    if (practice) {
      return modal(el('h3', '', labeled('flame', tr('Direct hit!', '¡Impacto directo!'))), el('p', '', tr(`You sank the ghost ${shipName}!`, `¡Hundiste al fantasma ${shipName}!`)));
    }
    return modal(el('h3', '', labeled('flame', tr('Direct hit!', '¡Impacto directo!'))), el('p', '', tr(`You sank the ${shipName} of u/${username}!`, `¡Hundiste el ${shipName} de u/${username}!`)), brag);
  };

  /** Fin de sesión: al quedarte sin disparos, el resumen y qué hacer ahora. Espera a que se cierre el aviso de hundimiento. */
  const endSession = (next: GameState, after: HTMLElement | null): void => {
    const open = (): void => showSession(next);
    if (after) after.addEventListener('dismiss', open, { once: true });
    else setTimeout(open, 900);
  };

  actionButton.addEventListener('click', async () => {
    const me = state.me;
    if (!selected || !me || busy) return;
    const cell = selected;
    // El termómetro se para donde esté en este instante y ese número es el daño del disparo.
    const damage = me.alive ? thermo.stop() : 0;
    busy = true;
    renderPanel();
    try {
      if (me.alive) {
        const response = await act.shoot({ ...cell, damage });
        await sea.play({ kind: 'shot', cells: response.cells });
        // Si el barco sigue a flote, la casilla queda apuntada para poder repetir.
        const keep = response.cells.some((c) => c.x === cell.x && c.y === cell.y && c.result === 'hit' && (c.hp ?? 0) > 0);
        selected = keep ? cell : null;
        if (response.cells.some((c) => c.result === 'hit')) navigator.vibrate?.(60);
        const taken = await playIncoming(response.incoming);
        const hadMap = isMapUnlocked('archipelago', progress());
        apply(response.state);
        if (!practice && !hadMap && isMapUnlocked('archipelago', progress())) {
          toast(tr(`New map unlocked: ${mapName('archipelago')}!`, `¡Mapa desbloqueado: ${mapName('archipelago')}!`), 'map');
        }
        // Sin disparos guardados la sesión termina: tarjeta con el resumen (la explicación de la recarga ya va en ella).
        const spent = !practice && !response.battleOver && response.state.me?.alive === true && response.state.me.shots === 0;
        if (!practice && !spent) {
          hint(
            'after-shot',
            tr('A new shot charges every 20 minutes, and you can keep up to 3.', 'Se carga un disparo nuevo cada 20 minutos y puedes guardar hasta 3.')
          );
        }
        const first = response.sunk[0];
        const sunkNotice = first ? showSunk(first.username, first.shipName) : null;
        // Va después del aviso de hundimiento para quedar encima: es lo urgente.
        if (taken > 0 && response.state.me?.alive && !response.battleOver) moveAdvice(taken);
        if (spent) {
          // Ya se ha enseñado hoy: al volver a abrir el juego con 0 disparos no se repite.
          seenOnce(`session-${response.state.battle.day}`);
          endSession(response.state, sunkNotice);
        }
        if (!first) {
          const hits = response.cells.filter((c) => c.result === 'hit').length;
          // En 3D el resultado sale como letrero sobre la casilla; en 2D se avisa con un mensaje.
          if (sea.mode() === '2d') {
            toast(
              hits > 0 ? hitText(response.cells) : tr(`Miss at ${cellLabel(cell)}`, `Agua en ${cellLabel(cell)}`),
              hits > 0 ? 'flame' : 'droplet'
            );
          }
        }
        if (response.battleOver) setTimeout(openResults, 800);
      } else {
        const response = await act.spy(cell);
        await sea.play({ kind: 'scan', cells: areaCells(cell, me.spyShape, sizes().enemy) });
        selected = null;
        await playIncoming(response.incoming);
        apply(response.state);
        toast(
          response.spotted.length > 0
            ? tr(`Spotted ${response.spotted.length} ship${response.spotted.length > 1 ? 's' : ''}! Your team can see them now.`, `¡${response.spotted.length} barco${response.spotted.length > 1 ? 's' : ''} localizado${response.spotted.length > 1 ? 's' : ''}! Tu equipo ya los ve.`)
            : tr('Area clear. No ships here.', 'Zona despejada. Aquí no hay barcos.'),
          'scan-eye'
        );
      }
    } catch (error) {
      toast(errorText(error));
      selected = null;
      await onRefresh();
    } finally {
      busy = false;
      renderPanel();
    }
  });

  async function moveClick(): Promise<void> {
    const me = state.me;
    if (!me || busy) return;
    if (!moveMode) {
      moveMode = true;
      moveTarget = null;
      redraw();
      renderPanel();
      return;
    }
    if (!moveTarget) return;
    const to = moveTarget;
    busy = true;
    renderPanel();
    try {
      const response = await act.move(to);
      await sea.play({ kind: 'move', from: response.from, to: response.to });
      moveMode = false;
      moveTarget = null;
      apply(response.state);
      toast(tr(`Moved to ${cellLabel(response.to)}. Enemy intel on ${cellLabel(response.from)} is now useless`, `Te moviste a ${cellLabel(response.to)}. La información enemiga sobre ${cellLabel(response.from)} ya no sirve`), 'navigation');
    } catch (error) {
      toast(errorText(error));
      await onRefresh();
    } finally {
      busy = false;
      renderPanel();
    }
  }

  // ---- Actividad del equipo: como mucho un aviso cada 5 s, agrupados ----
  const flushTeam = (): void => {
    teamTimer = undefined;
    if (pendingTeam === 0) return;
    toast(
      pendingTeam === 1
        ? tr('Your team sank a ship', 'Tu equipo hundió un barco')
        : tr(`${pendingTeam} ships sunk by your team`, `Tu equipo hundió ${pendingTeam} barcos`),
      'flame'
    );
    pendingTeam = 0;
    lastTeamToast = Date.now();
  };

  const watchTeam = (next: GameState): void => {
    const hits = next.enemy?.shots.filter(isWreck) ?? [];
    const fresh = hits.filter((s) => !known.has(cellKey(s)) && s.by !== next.me?.username);
    known = new Set(hits.map(cellKey));
    if (fresh.length === 0) return;
    pendingTeam += fresh.length;
    const wait = Math.max(0, 5000 - (Date.now() - lastTeamToast));
    if (!teamTimer) teamTimer = setTimeout(flushTeam, wait);
  };

  // ---- Cuenta atrás y repintado ----
  function render(): void {
    renderHeader();
    renderBanner();
    redraw();
    renderPanel();
    // Sin jugador en la batalla (por ejemplo, ya cerrada) solo queda el panel con los resultados.
    const playing = Boolean(state.me);
    hud.hidden = !playing;
    seas.hidden = !playing;
    shipPanel.hidden = !playing;
    arena.classList.toggle('solo', !playing);
  }

  const tick = setInterval(() => {
    if (document.visibilityState === 'hidden' || busy) return;
    const { me, battle } = state;
    // Hay algo que esperar si no hay acción lista o si todavía faltan disparos por cargar.
    const waiting = me ? !me.actionReady || (me.alive && me.shots < me.maxShots) : false;
    if (me && waiting && battle.status === 'open') {
      renderEnemyPanel();
      if (now() >= me.nextActionAt && !refreshing) {
        refreshing = true;
        void onRefresh().finally(() => {
          refreshing = false;
        });
      }
    }
  }, 1000);

  const onKey = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === 'Enter' && !actionButton.disabled) actionButton.click();
    else if (event.key === 'Escape') {
      selected = null;
      moveMode = false;
      moveTarget = null;
      redraw();
      renderPanel();
    }
  };
  document.addEventListener('keydown', onKey);

  render();
  if (!practice && initial.me?.alive && initial.battle.status === 'open') {
    hint(
      'aim',
      tr('Tap an enemy square, then FIRE. The thermometer sets your damage.', 'Toca una casilla enemiga y pulsa DISPARAR. El termómetro marca tu daño.')
    );
  }
  // Si vuelves con los disparos ya gastados, el resumen sale una vez al día (aquí no hay hundimiento que esperar).
  if (!practice && initial.me?.alive && initial.battle.status === 'open' && initial.me.shots === 0 && seenOnce(`session-${initial.battle.day}`)) {
    endSession(initial, null);
  }
  if (initial.me && !initial.me.alive && seenOnce(`spy-${initial.battle.day}`)) {
    hint('spy', tr('Scan an area to reveal enemy ships to your team.', 'Escanea una zona para mostrar los barcos enemigos a tu equipo.'));
    modal(
      el('h3', '', labeled('skull', tr('Your ship was sunk', 'Tu barco fue hundido'))),
      el('p', '', spyText())
    );
  }

  return {
    element: root,
    update: (next) => {
      if (busy) return;
      const wasAlive = state.me?.alive;
      watchTeam(next);
      offset = next.now - Date.now();
      state = next;
      if (wasAlive && next.me && !next.me.alive) {
        modal(
          el('h3', '', labeled('skull', tr('Your ship was sunk', 'Tu barco fue hundido'))),
          el('p', '', SPY_TEXT())
        );
        selected = null;
        moveMode = false;
        moveTarget = null;
      }
      render();
    },
    dispose: () => {
      clearInterval(tick);
      thermo.dispose();
      document.removeEventListener('keydown', onKey);
      if (teamTimer) clearTimeout(teamTimer);
      sea.dispose();
    },
  };
};
