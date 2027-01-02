import { COMBAT, requireSpacecraft, type ResearchModifiers } from '@orions-frontier/game-config';

/** Defense power of a station in a fight: its upgrades and its docked ships, research applied. */
export function defensePower(
  defenderFleets: Parameters<typeof resolveBattle>[1],
  stationDefense: number,
  defenderResearch: Pick<ResearchModifiers, 'shipDefense' | 'stationDefense'>
) {
  /** Per ship type, the own ships and all garrisons together. */
  const byShip: Record<string, number> = {};
  let ships = 0;
  for (const fleet of defenderFleets) {
    const docked = Math.max(0, fleet.amount - fleet.lockedAmount);
    if (docked === 0) continue;
    const defense =
      docked *
      requireSpacecraft(fleet.spacecraftKey).defense *
      (fleet.shipDefense ?? defenderResearch.shipDefense);
    byShip[fleet.spacecraftKey] = (byShip[fleet.spacecraftKey] ?? 0) + defense;
    ships += defense;
  }
  const station = stationDefense * defenderResearch.stationDefense;
  return { station, ships, byShip, total: station + ships };
}

/**
 * One fight without side effects. Attack power (fleet attack) meets defense power (station defense
 * plus docked ships' defense). The stronger side wins; the loser loses every ship in the fight and
 * the winner loses `(loser ÷ winner)^COMBAT.LOSS_EXPONENT` of each group, rounded down. Station
 * defense takes no harm in the battle itself, and a ship's defense only counts at home. Returns the losses per
 * attacking group key and per defending fleet row id, and what each ship type brought into the fight.
 */
export function resolveBattle(
  groups: readonly { key: string; amount: number; spacecraft: { attack: number } }[],
  defenderFleets: readonly {
    id: string;
    spacecraftKey: string;
    amount: number;
    lockedAmount: number;
    /** A garrison brings its owner's ship research; defaults to the defender's. */
    shipDefense?: number;
  }[],
  stationDefense: number,
  attackerResearch: Pick<ResearchModifiers, 'attack'>,
  defenderResearch: Pick<ResearchModifiers, 'shipDefense' | 'stationDefense'>
) {
  const fleets = defenderFleets.map((fleet) => ({
    id: fleet.id,
    docked: Math.max(0, fleet.amount - fleet.lockedAmount),
  }));
  const defense = defensePower(defenderFleets, stationDefense, defenderResearch);
  const defenderPower = defense.total;
  const attackByShip: Record<string, number> = {};
  let attackerPower = 0;
  for (const group of groups) {
    const attack = group.amount * group.spacecraft.attack * attackerResearch.attack;
    attackByShip[group.key] = attack;
    attackerPower += attack;
  }

  const winner: 'attacker' | 'defender' = attackerPower > defenderPower ? 'attacker' : 'defender';
  // Below 1 for the winner, so each of its groups keeps at least one ship.
  const winnerShare =
    winner === 'attacker'
      ? (defenderPower / attackerPower) ** COMBAT.LOSS_EXPONENT
      : defenderPower > 0
        ? (attackerPower / defenderPower) ** COMBAT.LOSS_EXPONENT
        : 0;
  const attackerShare = winner === 'attacker' ? winnerShare : 1;
  const defenderShare = winner === 'defender' ? winnerShare : 1;

  const attackerLosses = new Map<string, number>();
  for (const group of groups) {
    const losses = Math.floor(group.amount * attackerShare);
    if (losses > 0) attackerLosses.set(group.key, losses);
  }
  const defenderLosses = new Map<string, number>();
  for (const fleet of fleets) {
    const losses = Math.floor(fleet.docked * defenderShare);
    if (losses > 0) defenderLosses.set(fleet.id, losses);
  }
  return {
    attackerLosses,
    defenderLosses,
    winner,
    attackerPower,
    defenderPower,
    attackByShip,
    defenseByShip: defense.byShip,
  };
}

/**
 * A won wave takes `COMBAT.LOOT_SHARE` of every unprotected resource. Short cargo is split in
 * proportion to those amounts; rounding leftovers move on to the next resource, so it always fills.
 */
export function lootFromStock(
  resources: readonly { resourceKey: string; amount: number }[],
  protectedAmount: number,
  cargoCapacity: number
): Record<string, number> {
  const lootable = resources.map(({ resourceKey, amount }) => ({
    resourceKey,
    amount: Math.floor(Math.max(0, amount - protectedAmount) * COMBAT.LOOT_SHARE),
  }));
  const loot: Record<string, number> = {};
  let lootableLeft = lootable.reduce((sum, { amount }) => sum + amount, 0);
  let cargoLeft = Math.min(cargoCapacity, lootableLeft);
  for (const { resourceKey, amount } of lootable) {
    if (cargoLeft <= 0) break;
    // The last resource divides by itself and takes exactly what is left.
    const taken = Math.floor((cargoLeft * amount) / lootableLeft);
    if (taken > 0) loot[resourceKey] = taken;
    lootableLeft -= amount;
    cargoLeft -= taken;
  }
  return loot;
}
