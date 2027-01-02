import type { BotStrength } from '../../lib/db/schema/bot-controllers.js';
import type { SeededRng } from '../../lib/world-gen/rng.js';

/** Bots leave this many free slots in every sector for players, with colonies as well. */
export const SLOTS_KEPT_FREE = 2;
/** How far a raid on a bot is worth flying: 38 minutes one way for a Merlin. */
export const BOT_REACH = 6_000;
const NEAR_PLAYERS_REACH = 8_000;
const CROWDED_REACH = 4_000;

interface Point {
  x: number;
  y: number;
}

export interface SettledStation extends Point {
  owner: 'player' | 'bot';
  /** The owner looked in lately; only such players attract bots. */
  active: boolean;
  /** The owner has just started and gets no strong neighbor. */
  newcomer: boolean;
}

/** Near active players, anywhere on the map, or within reach of a point. */
export type BotPlace = 'near_players' | 'anywhere' | Point;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The slot a new bot settles on, out of the `slots` bots may take; undefined if none fits. Groups of
 * active players attract the most, bots already there the less.
 */
export function chooseSlot<T extends Point>(
  rng: SeededRng,
  slots: readonly T[],
  stations: readonly SettledStation[],
  place: BotPlace,
  strength: BotStrength
): T | undefined {
  const allowed = slots.filter(
    (slot) =>
      (typeof place === 'string' || distance(slot, place) <= BOT_REACH) &&
      (strength !== 'strong' ||
        !stations.some((station) => station.newcomer && distance(slot, station) <= BOT_REACH))
  );
  const players = stations.filter((station) => station.owner === 'player' && station.active);
  const bots = stations.filter((station) => station.owner === 'bot');
  const weights = allowed.map((slot) => {
    if (place === 'anywhere') return 1;
    const attraction = players.reduce(
      (sum, player) => sum + Math.max(0, 1 - distance(slot, player) / NEAR_PLAYERS_REACH),
      0
    );
    return attraction / (1 + bots.filter((bot) => distance(slot, bot) <= CROWDED_REACH).length);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  // Without an active player in reach every slot is as good as the next.
  if (total === 0) return allowed[Math.floor(rng.next() * allowed.length)];
  let left = rng.next() * total;
  return allowed.find((_, index) => (left -= weights[index] ?? 0) < 0) ?? allowed.at(-1);
}
