// Barcos fantasma para pruebas: jugadores falsos que llenan los dos mares y disparan cada hora.
import { isSunk } from './actions.ts';
import { getBattle, sizeOf } from './battle.ts';
import type { Ctx } from './context.ts';
import { getPlayer, joinBattle } from './join.ts';
import { keys } from './keys.ts';
import { shoot } from './shoot.ts';
import { damageAt } from '../../shared/rules.ts';
import { otherSide, type Side } from '../../shared/victory.ts';

const NAMES = ['Kraken', 'Barnacle', 'Mariner', 'Tidewalker', 'Saltbeard', 'Driftwood', 'Corsair', 'Blackpearl'];
const SHIPS = ['Sea Wolf', 'Storm Chaser', 'Lucky Gull', 'Iron Tide', 'Rusty Anchor', 'Night Heron', 'Salty Dog', 'Wave Rider'];
const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange'];

/** Nombre de usuario de un fantasma ("Kraken_A0"): no es una cuenta de Reddit. */
export const GHOST_NAME = new RegExp(`^(${NAMES.join('|')})_[AB]\\d+$`);

const ghostId = (side: Side, index: number): string => `ghost_${side}${index}`;

/** Une `perSide` fantasmas a cada bando. Se puede repetir sin duplicarlos. Devuelve cuántos se añadieron. */
export const spawnGhosts = async (ctx: Ctx, day: string, perSide: number): Promise<number> => {
  let added = 0;
  for (const side of ['A', 'B'] as const) {
    for (let i = 0; i < perSide; i += 1) {
      const userId = ghostId(side, i);
      if (await getPlayer(ctx, day, userId)) continue;
      const username = `${NAMES[i % NAMES.length]}_${side}${i}`;
      // Se fija el barco antes de unirse para que no salga el nombre por defecto.
      await ctx.store.hSetNX(keys.ship(userId), 'name', SHIPS[(i + (side === 'A' ? 0 : 3)) % SHIPS.length] ?? 'Ghost');
      await ctx.store.hSet(keys.ship(userId), {
        username,
        color: COLORS[(i + (side === 'A' ? 0 : 2)) % COLORS.length] ?? 'blue',
      });
      await joinBattle(ctx, { day, userId, username, side });
      added += 1;
    }
  }
  return added;
};

/** Cada fantasma vivo dispara una vez a una casilla al azar del mar enemigo (con la espera normal). */
export const ghostsShoot = async (ctx: Ctx, day: string): Promise<void> => {
  const battle = await getBattle(ctx, day);
  if (!battle || battle.status !== 'open') return;
  const real: Ctx = { ...ctx, unlimited: false };
  const players = await ctx.store.hGetAll(keys.players(day));
  for (const userId of Object.keys(players)) {
    if (!userId.startsWith('ghost_')) continue;
    const player = await getPlayer(ctx, day, userId);
    if (!player || (await isSunk(ctx, day, userId))) continue;
    const size = sizeOf(battle, otherSide(player.side));
    try {
      await shoot(real, {
        day,
        userId,
        cell: { x: Math.floor(ctx.random() * size), y: Math.floor(ctx.random() * size) },
        damage: damageAt(ctx.random()),
      });
    } catch {
      // Casilla repetida o espera activa: ese fantasma simplemente no dispara esta hora.
    }
  }
};
