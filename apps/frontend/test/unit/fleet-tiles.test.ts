import { expect, test } from 'vitest';
import type { SpacecraftRole } from '@orions-frontier/shared';
import { fleetTiles } from '../../src/features/overview/fleet-tiles';

const ships = (key: string, role: SpacecraftRole, amount: number, lockedAmount: number) => ({
  definition: { key, name: key, image: null, role, miningRate: role === 'miner' ? 600 : 0 },
  amount,
  lockedAmount,
});

test('lists owned ship types, largest group first, with what they are doing', () => {
  const owned = [
    ships('merlin', 'fighter', 5, 0),
    ships('javelin', 'fighter', 0, 0),
    ships('hammer', 'bomber', 2, 2),
    ships('mole', 'miner', 30, 27),
    ships('titan', 'miner', 4, 4),
    ships('courier', 'transport', 3, 1),
  ];
  const tiles = fleetTiles(owned, true);
  expect(tiles.map(({ key, amount, note, idle }) => [key, amount, note, idle])).toEqual([
    ['mole', 30, '3 idle', true],
    ['merlin', 5, 'docked', false],
    ['titan', 4, 'all working', false],
    ['courier', 3, '2 docked, 1 away', false],
    ['hammer', 2, 'all away', false],
  ]);
});

test('docked salvagers are idle only while there is something to salvage', () => {
  const owned = [ships('collector', 'salvager', 3, 1), ships('reclaimer', 'salvager', 2, 2)];
  const notes = (salvageInRange: boolean) =>
    fleetTiles(owned, salvageInRange).map(({ note, idle }) => [note, idle]);
  expect(notes(true)).toEqual([
    ['2 idle', true],
    ['all working', false],
  ]);
  expect(notes(false)).toEqual([
    ['2 docked, 1 away', false],
    ['all working', false],
  ]);
});
