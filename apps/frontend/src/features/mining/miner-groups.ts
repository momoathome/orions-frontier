import {
  activeMiners,
  estimateAssignmentCycle,
  getMiningTripPhase,
  getMiningTripPhaseEndsAt,
  type AsteroidDetail,
  type AsteroidVein,
  type MiningTripPhase,
} from '@orions-frontier/shared';

export type Assignment = AsteroidDetail['assignments'][number];

/** Miners of one ship type from one station. */
export interface OperationGroup {
  key: string;
  stationId: string | null;
  spacecraftName: string;
  assignments: Assignment[];
  totalAmount: number;
  activeAmount: number;
  recallRequestedAmount: number;
  isOwn: boolean;
}

export function groupAssignments(
  assignments: readonly Assignment[],
  ownStationId: string | null
): OperationGroup[] {
  const groups = new Map<string, OperationGroup>();
  for (const assignment of assignments) {
    const key = `${assignment.stationId}:${assignment.spacecraftKey}`;
    const group = groups.get(key) ?? {
      key,
      stationId: assignment.stationId,
      spacecraftName: assignment.spacecraftName,
      assignments: [],
      totalAmount: 0,
      activeAmount: 0,
      recallRequestedAmount: 0,
      isOwn: assignment.stationId === ownStationId,
    };
    group.assignments.push(assignment);
    group.totalAmount += assignment.assignedAmount;
    group.activeAmount += activeMiners(assignment);
    group.recallRequestedAmount += assignment.recallRequestedAmount;
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Hours until empty once new miners, alone done in `ownHours`, join what already mines there. */
export const joinedDepletionHours = (
  remaining: number,
  ownHours: number,
  currentPerHour: number
): number => remaining / (currentPerHour + remaining / ownHours);

/** Every load takes from all veins by what is left in them, so a yield splits the same way. */
export function yieldPerVein<Vein extends Pick<AsteroidVein, 'remainingAmount'>>(
  veins: readonly Vein[],
  perHour: number
): { vein: Vein; perHour: number }[] {
  const remaining = veins.reduce((sum, vein) => sum + vein.remainingAmount, 0);
  return veins.map((vein) => ({
    vein,
    perHour: remaining > 0 ? (perHour * vein.remainingAmount) / remaining : 0,
  }));
}

const tripTiming = (trip: NonNullable<Assignment['activeTrip']>) => ({
  purpose: trip.purpose,
  departedAt: Date.parse(trip.departedAt),
  arrivesAt: Date.parse(trip.arrivesAt),
});

/** When the recalled miners of one assignment land at their station and what they bring. */
export interface Homecoming {
  assignment: Assignment;
  /** Recalled ships. */
  amount: number;
  phase: MiningTripPhase;
  arrivesAt: number;
  /** The way back is only booked at the asteroid; until then the arrival is a forecast. */
  estimated: boolean;
  /** Load of the whole flight, also of miners that keep mining. */
  cargo: { resourceKey: string; amount: number }[];
}

export const cargoList = (manifest: Partial<Record<string, number>> | null | undefined) =>
  Object.entries(manifest ?? {}).flatMap(([resourceKey, amount]) =>
    amount ? [{ resourceKey, amount }] : []
  );

/** Null while the assignment has no trip. `recalled` tries out a recall not requested yet. */
export function homecoming(
  assignment: Assignment,
  now: number,
  recalled = assignment.recallRequestedAmount
): Homecoming | null {
  const trip = assignment.activeTrip;
  if (!trip) return null;
  const { departedAt, arrivesAt } = tripTiming(trip);
  const base = { assignment, amount: recalled, cargo: cargoList(trip.cargoManifest) };
  if (trip.purpose === 'mining_return') {
    const phase = now < departedAt ? 'mining' : 'returning';
    return { ...base, phase, arrivesAt, estimated: false };
  }
  // Recalled miners wait for those of their flight that still mine; alone they turn around at once.
  const miningMs =
    recalled < assignment.assignedAmount
      ? (assignment.spacecraftCargo / assignment.spacecraftMiningRate) * 3_600_000
      : 0;
  return {
    ...base,
    phase: 'outbound',
    arrivesAt: arrivesAt + miningMs + (arrivesAt - departedAt),
    estimated: true,
  };
}

/** Homecomings of all recalled miners among these assignments, earliest first. */
export const recalledHomecomings = (
  assignments: readonly Assignment[],
  now: number
): Homecoming[] =>
  assignments
    .flatMap((assignment) =>
      assignment.recallRequestedAmount > 0 ? (homecoming(assignment, now) ?? []) : []
    )
    .sort((left, right) => left.arrivesAt - right.arrivesAt);

/** The next flight that lands with cargo; null while nobody is on a trip. */
export const nextHomecoming = (
  assignments: readonly Assignment[],
  now: number
): Homecoming | null =>
  assignments
    .flatMap((assignment) => homecoming(assignment, now) ?? [])
    // Ships recalled on the way out come back empty.
    .filter(
      (home) => home.arrivesAt > now && (home.cargo.length > 0 || activeMiners(home.assignment) > 0)
    )
    .sort((left, right) => left.arrivesAt - right.arrivesAt)[0] ?? null;

/** Spreads a recall over a group's assignments; the miners that are home first go first. */
export function planRecall(
  group: OperationGroup,
  amount: number,
  now: number
): { assignment: Assignment; amount: number; home: Homecoming | null }[] {
  const homeWith = (assignment: Assignment, extra: number) =>
    homecoming(assignment, now, assignment.recallRequestedAmount + extra);
  let left = amount;
  return group.assignments
    .map((assignment) => ({
      assignment,
      home: homeWith(assignment, Math.min(amount, activeMiners(assignment))),
    }))
    .sort((a, b) => (a.home?.arrivesAt ?? Infinity) - (b.home?.arrivesAt ?? Infinity))
    .flatMap(({ assignment }) => {
      const taken = Math.min(left, activeMiners(assignment));
      left -= taken;
      return taken > 0 ? [{ assignment, amount: taken, home: homeWith(assignment, taken) }] : [];
    });
}

/** What the asteroid loses less per hour once these miners are recalled. */
export const recalledPerHour = (
  plan: readonly { assignment: Assignment; amount: number }[]
): number =>
  plan.reduce(
    (sum, { assignment, amount }) =>
      sum + (estimateAssignmentCycle(assignment, 0)?.deliveryPerHourPerMiner ?? 0) * amount,
    0
  );

export function phaseLabel(assignment: Assignment, now: number): string {
  const trip = assignment.activeTrip;
  if (!trip) return 'WAITING';
  return getMiningTripPhase(tripTiming(trip), now)?.toUpperCase() ?? 'WAITING';
}

/** "5 outbound, 3 mining": what the ships that keep working are doing right now. */
export function phaseSummary(
  assignments: readonly Assignment[],
  now: number,
  salvage: boolean
): string {
  const counts: Record<string, number> = { OUTBOUND: 0, MINING: 0, RETURNING: 0, WAITING: 0 };
  for (const assignment of assignments) {
    const phase = phaseLabel(assignment, now);
    counts[phase] = (counts[phase] ?? 0) + activeMiners(assignment);
  }
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(
      ([phase, count]) =>
        `${count} ${phase === 'MINING' && salvage ? 'salvaging' : phase.toLowerCase()}`
    )
    .join(', ');
}

export function phaseDeadline(assignment: Assignment, now: number): number | null {
  const trip = assignment.activeTrip;
  return trip ? getMiningTripPhaseEndsAt(tripTiming(trip), now) : null;
}

export function phaseDescription(assignment: Assignment, now: number): string {
  switch (phaseLabel(assignment, now)) {
    case 'OUTBOUND':
      return 'Asteroid arrival';
    case 'MINING':
      return 'Return begins';
    case 'RETURNING':
      return 'Station arrival';
    default:
      return 'Awaiting next trip';
  }
}
