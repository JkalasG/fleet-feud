// Claves de Redis. Todo lo de una batalla cuelga de su día 'YYYY-MM-DD'.
import type { Side } from '../../shared/victory.ts';

export const keys = {
  /** Día de la batalla abierta actualmente. */
  currentDay: 'ff:current',
  /** Post → día de su batalla. */
  postDay: (postId: string) => `ff:post:${postId}`,
  /** Encuesta forzada por moderadores para un día. */
  pollOverride: (day: string) => `ff:poll-override:${day}`,
  /** Días ya cerrados cuyo comentario resumen aún no se ha podido publicar. */
  pendingComments: 'ff:pending-comments',
  /** Bloqueo mientras se crea el post de un día, para no publicar dos veces. */
  creating: (day: string) => `ff:creating:${day}`,
  /** Usuarios excluidos del juego por moderadores. */
  banned: 'ff:banned',
  /** Preguntas añadidas por moderadores: id → encuesta en JSON. */
  extraPolls: 'ff:extra-polls',

  battle: (day: string) => `ff:b:${day}`,
  /** userId → bando elegido. */
  players: (day: string) => `ff:b:${day}:players`,
  player: (day: string, userId: string) => `ff:b:${day}:p:${userId}`,
  /** Barcos por casilla en el mar de un bando: casilla → userId. */
  occupancy: (day: string, sea: Side) => `ff:b:${day}:occ:${sea}`,
  /** Disparos recibidos en el mar de un bando: casilla → resultado. */
  shots: (day: string, sea: Side) => `ff:b:${day}:shots:${sea}`,
  /** Casillas reveladas por espías en el mar de un bando: casilla → revelación. */
  scans: (day: string, sea: Side) => `ff:b:${day}:scans:${sea}`,
  /** userId → momento en que se hundió su barco. */
  sunk: (day: string) => `ff:b:${day}:sunk`,
  /** userId → puntos de daño que ha recibido su barco (si no aparece, está entero). */
  damage: (day: string) => `ff:b:${day}:dmg`,
  /** userId → aviso de "te han localizado". */
  spotted: (day: string) => `ff:b:${day}:spotted`,
  /** Reservas de disparos (por hueco de 20 min) y de escaneos (por hora). */
  cooldowns: (day: string) => `ff:b:${day}:cd`,
  /** userId → momento del movimiento del día. */
  moved: (day: string) => `ff:b:${day}:moved`,
  /** Rankings del día. */
  board: (day: string, name: 'gunners' | 'spies' | 'survivors') =>
    `ff:b:${day}:lb:${name}`,
  /** Resultado final de un jugador en el día. */
  result: (day: string, userId: string) => `ff:b:${day}:res:${userId}`,

  /** Barco persistente de un usuario. */
  ship: (userId: string) => `ff:ship:${userId}`,
} as const;
