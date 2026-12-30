import { expect, test } from 'vitest';
import type { SpacecraftRole } from '@orions-frontier/shared';
import { fleetTiles } from '../../src/features/overview/fleet-tiles';

const ships = (key: string, role: SpacecraftRole, amount: number, lockedAmount: number) => ({
  definition: { key, name: key, image: null, role, miningRate: role === 'miner' ? 600 : 0 },
  amount,
  lockedAmount,
});

test('lists owned ship types, largest group first, with what they are doing', () => {
  const tiles = fleetTiles([
    ships('merlin', 'fighter', 5, 0),
    ships('javelin', 'fighter', 0, 0),
    ships('hammer', 'bomber', 2, 2),
    ships('mole', 'miner', 30, 27),
    ships('titan', 'miner', 4, 4),
    ships('courier', 'transport', 3, 1),
  ]);
  expect(tiles.map(({ key, amount, note, idle }) => [key, amount, note, idle])).toEqual([
    ['mole', 30, '3 idle', true],
    ['merlin', 5, 'docked', false],
    ['titan', 4, 'all working', false],
    ['courier', 3, '2 docked, 1 away', false],
    ['hammer', 2, 'all away', false],
  ]);
});
