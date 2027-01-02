import { expect, test } from 'vitest';
import {
  groupAssignments,
  homecoming,
  joinedDepletionHours,
  nextHomecoming,
  phaseLabel,
  phaseSummary,
  planRecall,
  recalledHomecomings,
  recalledPerHour,
  yieldPerVein,
  type Assignment,
} from '../../src/features/mining/miner-groups';

const assignment = (overrides: Partial<Assignment>): Assignment => ({
  id: 'a1',
  stationId: 'own',
  spacecraftKey: 'miner',
  spacecraftName: 'Miner',
  spacecraftMiningRate: 1,
  spacecraftCargo: 10,
  assignedAmount: 4,
  assignedAt: '2026-01-01T00:00:00Z',
  recallRequestedAt: null,
  recallRequestedAmount: 0,
  warpFuelPerTrip: null,
  activeTrip: null,
  ...overrides,
});

test('miners of one ship type from one station form one group, recalls count separately', () => {
  const groups = groupAssignments(
    [
      assignment({ id: 'a1' }),
      assignment({ id: 'a2', assignedAmount: 3, recallRequestedAmount: 1 }),
      assignment({ id: 'b1', stationId: null }),
    ],
    'own'
  );

  expect(groups).toHaveLength(2);
  expect(groups[0]).toMatchObject({
    isOwn: true,
    totalAmount: 7,
    activeAmount: 6,
    recallRequestedAmount: 1,
  });
  expect(groups[1]).toMatchObject({ isOwn: false, totalAmount: 4 });
});

const MINUTE = 60_000;
/** Four miners that need 6 minutes per load. */
const flight = (
  id: string,
  purpose: 'mine' | 'mining_return',
  departs: number,
  arrives: number,
  overrides: Partial<Assignment> = {}
) =>
  assignment({
    id,
    spacecraftMiningRate: 100,
    activeTrip: {
      id: `trip-${id}`,
      purpose,
      groupSize: 4,
      departedAt: new Date(departs * MINUTE).toISOString(),
      arrivesAt: new Date(arrives * MINUTE).toISOString(),
      cargoManifest: purpose === 'mining_return' ? { carbon: 30, kyber_crystal: 10 } : null,
    },
    ...overrides,
  });

test('recalled miners that mine or fly back land when their trip arrives, with its cargo', () => {
  const trip = flight('a', 'mining_return', 5, 8, { recallRequestedAmount: 4 });
  const home = { amount: 4, arrivesAt: 8 * MINUTE, estimated: false };

  expect(homecoming(trip, 4 * MINUTE)).toMatchObject({ ...home, phase: 'mining' });
  expect(homecoming(trip, 6 * MINUTE)).toMatchObject({
    ...home,
    phase: 'returning',
    cargo: [
      { resourceKey: 'carbon', amount: 30 },
      { resourceKey: 'kyber_crystal', amount: 10 },
    ],
  });
});

test('miners recalled on the way out turn around empty, or wait for the rest of their flight', () => {
  const out = (recallRequestedAmount: number) =>
    homecoming(flight('a', 'mine', 0, 3, { recallRequestedAmount }), MINUTE);

  expect(out(4)).toMatchObject({
    phase: 'outbound',
    arrivesAt: 6 * MINUTE,
    estimated: true,
    cargo: [],
  });
  expect(out(1)?.arrivesAt).toBe(12 * MINUTE);
});

test('only recalled miners come home for good, earliest first', () => {
  const homes = recalledHomecomings(
    [
      flight('late', 'mining_return', 5, 8, { recallRequestedAmount: 1 }),
      flight('stays', 'mining_return', 1, 4),
      flight('early', 'mining_return', 2, 5, { recallRequestedAmount: 2 }),
      assignment({ id: 'waiting', recallRequestedAmount: 1 }),
    ],
    3 * MINUTE
  );
  expect(homes.map((home) => [home.assignment.id, home.amount])).toEqual([
    ['early', 2],
    ['late', 1],
  ]);
});

test('a recall takes the miners first that are home first, never more than still mine', () => {
  const groups = groupAssignments(
    [
      flight('late', 'mining_return', 5, 8),
      flight('early', 'mining_return', 2, 5, { recallRequestedAmount: 1 }),
    ],
    'own'
  );
  const plan = (amount: number) =>
    groups
      .flatMap((group) => planRecall(group, amount, 3 * MINUTE))
      .map((part) => [part.assignment.id, part.amount]);

  expect(plan(0)).toEqual([]);
  expect(plan(2)).toEqual([['early', 2]]);
  expect(plan(5)).toEqual([
    ['early', 3],
    ['late', 2],
  ]);
});

test('a miner without a trip waits', () => {
  expect(phaseLabel(assignment({}), Date.now())).toBe('WAITING');
});

test('new miners join the rate of the miners already there', () => {
  // 1000 left, 100/h from the new miners: 10 h alone, 2.5 h with another 300/h.
  expect(joinedDepletionHours(1000, 10, 0)).toBe(10);
  expect(joinedDepletionHours(1000, 10, 300)).toBe(2.5);
});

test('the yield splits over the veins by what is left in them and adds up to the total', () => {
  const veins = [{ remainingAmount: 700 }, { remainingAmount: 300 }, { remainingAmount: 0 }];

  expect(yieldPerVein(veins, 2000).map(({ perHour }) => perHour)).toEqual([1400, 600, 0]);
  expect(yieldPerVein([{ remainingAmount: 0 }], 2000)[0]?.perHour).toBe(0);
});

test('a recall takes away the rate of exactly the miners it calls home', () => {
  // 10 cargo at 20/h is half an hour of mining, plus 15 min each way: one load per hour.
  const trip = {
    id: 't1',
    purpose: 'mine' as const,
    groupSize: 4,
    departedAt: '2026-01-01T00:00:00Z',
    arrivesAt: '2026-01-01T00:15:00Z',
    cargoManifest: null,
  };
  const [group] = groupAssignments(
    [assignment({ spacecraftMiningRate: 20, activeTrip: trip })],
    'own'
  );
  if (!group) throw new Error('No group');

  const now = Date.parse('2026-01-01T00:05:00Z');
  expect(recalledPerHour(planRecall(group, 1, now))).toBeCloseTo(10);
  expect(recalledPerHour(planRecall(group, 4, now))).toBeCloseTo(40);
  expect(recalledPerHour([])).toBe(0);
});

test('the source row sums up what its ships do and when the next cargo lands', () => {
  const list = [
    flight('out', 'mine', 0, 3),
    flight('working', 'mining_return', 5, 8),
    flight('gone', 'mine', 0, 2, { recallRequestedAmount: 4 }),
  ];

  expect(phaseSummary(list, MINUTE, false)).toBe('4 outbound, 4 mining');
  expect(phaseSummary(list, MINUTE, true)).toBe('4 outbound, 4 salvaging');
  // The recalled flight is home first but empty.
  expect(nextHomecoming(list, MINUTE)?.assignment.id).toBe('working');
});
