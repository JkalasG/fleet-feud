// Comentario fijado en cada post de batalla: las reglas en tres líneas para quien llega sin saber jugar.
import { MAX_HP, MAX_SHOTS, SHOT_RECHARGE_MS } from '../../shared/rules.ts';

export const howToComment = (): string => {
  const minutes = SHOT_RECHARGE_MS / 60_000;
  return [
    '**How to play Fleet Feud ⚓**',
    '',
    `1. Pick a side and your ship joins that fleet (${MAX_HP} HP each).`,
    '2. Tap a square in the enemy sea and press **Fire**. The thermometer stops and its number (1 to 5) is your damage. The small bands hit hardest.',
    `3. You keep up to ${MAX_SHOTS} shots and a new one charges every ${minutes} minutes. If you are sunk you become a spy and reveal enemy ships to your team.`,
    '',
    'The side that sinks the biggest % of the enemy fleet by midnight UTC wins. Share your result in a comment! #FleetFeud',
  ].join('\n');
};
