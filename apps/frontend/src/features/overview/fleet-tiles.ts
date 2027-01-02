import type { StationSpacecraftWithDefinition } from '@orions-frontier/shared';

export interface FleetTile {
  key: string;
  name: string;
  image: string | null;
  amount: number;
  /** What these ships do right now. */
  note: string;
  /** Miners or salvagers that could work but do not. */
  idle: boolean;
}

type OwnedShips = Pick<StationSpacecraftWithDefinition, 'amount' | 'lockedAmount'> & {
  definition: Pick<
    StationSpacecraftWithDefinition['definition'],
    'key' | 'name' | 'image' | 'role' | 'miningRate'
  >;
};

/** The station's ship types, largest group first; docked salvagers idle only with a target around. */
export function fleetTiles(ships: readonly OwnedShips[], salvageInRange: boolean): FleetTile[] {
  return ships
    .filter((ship) => ship.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map(({ definition, amount, lockedAmount }) => {
      const docked = amount - lockedAmount;
      const miner = definition.role === 'miner' && definition.miningRate > 0;
      const worker = miner || (definition.role === 'salvager' && (salvageInRange || docked === 0));
      return {
        key: definition.key,
        name: definition.name,
        image: definition.image,
        amount,
        note: worker ? workerNote(docked) : dockedNote(docked, lockedAmount),
        idle: worker && docked > 0,
      };
    });
}

const workerNote = (docked: number) => (docked > 0 ? `${docked} idle` : 'all working');

function dockedNote(docked: number, away: number): string {
  if (away === 0) return 'docked';
  return docked === 0 ? 'all away' : `${docked} docked, ${away} away`;
}
