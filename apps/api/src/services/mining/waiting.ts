import { requireSpacecraft, warpCost } from '@orions-frontier/game-config';
import { getDb, type Tx } from '../../lib/db/index.js';
import type { PlaytestCompletionEvent } from '../../lib/completion-events.js';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import { calcDistance } from '../../lib/travel.js';
import { recordProgress } from '../achievements/index.js';
import {
  deleteAsteroidAssignment,
  findAsteroidForUpdate,
  findAssignmentRouteForUpdate,
  insertAsteroidAssignment,
  listAsteroidVeins,
  listWaitingAssignments,
  listStationsWithWaitingMiners,
  sumAsteroidRemainingAmount,
  updateAsteroidAssignment,
} from '../map/index.js';
import { getStationResearchModifiers } from '../research/index.js';
import {
  findStationForUpdate,
  findStationSpacecraftByKey,
  payStationCosts,
  reserveSpacecraft,
  shipsWithRoomInFlight,
} from '../station/index.js';
import { clearIfMinedOut, sendMinersOut } from './assignment.js';
import { assignIdleMiners, largestResource } from './autonomy.js';

// Miners a damaged Dock grounded wait docked and keep their job (`waitingAmount`). This pass starts
// them again once the Dock has room for them in flight. Docked ships may be lost in a fight or sent
// elsewhere meanwhile; whoever is no longer there has left the job.

/** Starts waiting miners where there is room; the checks under the station lock make a rerun safe. */
export async function resumeWaitingMiners(
  context: GameExecutionContext
): Promise<PlaytestCompletionEvent[]> {
  const db = getDb();
  const events: PlaytestCompletionEvent[] = [];
  for (const stationId of await listStationsWithWaitingMiners(db)) {
    const resumed = await db.transaction(async (tx) => {
      const assigned = await resumeAtStation(tx, stationId, context);
      return [...assigned, ...(await recordProgress(tx, context.now, assigned))];
    });
    events.push(...resumed);
  }
  return events;
}

async function resumeAtStation(
  tx: Tx,
  stationId: string,
  context: GameExecutionContext
): Promise<PlaytestCompletionEvent[]> {
  const station = await findStationForUpdate(tx, stationId);
  if (!station || station.destroyedAt) return [];
  const events: PlaytestCompletionEvent[] = [];
  /** Docked ships that waiting groups further up the list already count on. */
  const claimed = new Map<string, number>();
  for (const { id, asteroidId } of await listWaitingAssignments(tx, stationId)) {
    // Asteroid before assignment, like a returning group.
    await findAsteroidForUpdate(tx, asteroidId);
    const group = await findAssignmentRouteForUpdate(tx, id);
    if (!group || group.waitingAmount === 0) continue;
    const { spacecraftKey } = group;
    const row = await findStationSpacecraftByKey(tx, stationId, spacecraftKey);
    const docked = row ? row.amount - row.lockedAmount - (claimed.get(spacecraftKey) ?? 0) : 0;
    const present = Math.max(0, Math.min(group.waitingAmount, docked));
    // A recall stops the docked ones first.
    const recalled = Math.min(group.recallRequestedAmount, present);
    let waiting = present - recalled;

    const { visibleResources } = await getStationResearchModifiers(tx, stationId);
    const exhausted = (await sumAsteroidRemainingAmount(tx, asteroidId, visibleResources)) <= 0;
    const idle = exhausted ? waiting : 0;
    waiting -= idle;

    const starting =
      row && waiting > 0
        ? await shipsWithRoomInFlight(tx, stationId, { spacecraftKey, amount: waiting })
        : 0;
    const flying = group.assignedAmount - group.waitingAmount;
    const whole = flying === 0 && starting === waiting && starting > 0;
    if (row && starting > 0 && (await reserveSpacecraft(tx, row.id, starting))) {
      const asteroid = { id: asteroidId, x: group.asteroidX, y: group.asteroidY };
      // Ships of the group still out keep the assignment; the others go on as a group of their own.
      const assignmentId = whole
        ? id
        : await insertAsteroidAssignment(tx, {
            id: context.nextId('assignment'),
            asteroidId,
            stationId,
            spacecraftKey,
            assignedAmount: starting,
            assignedAt: context.now,
            status: 'traveling_to_asteroid',
            warp: group.warp,
          });
      const { crew } = requireSpacecraft(spacecraftKey);
      const warp =
        group.warp &&
        !(await payStationCosts(tx, stationId, {
          hydrogenium: warpCost(calcDistance(station, asteroid), crew * starting, 2),
        }));
      await sendMinersOut(
        tx,
        {
          station,
          asteroid,
          assignmentId,
          stationSpacecraftId: row.id,
          spacecraftKey,
          amount: starting,
          departedAt: context.now,
          warp,
        },
        context
      );
      waiting -= starting;
    }
    claimed.set(spacecraftKey, (claimed.get(spacecraftKey) ?? 0) + waiting);

    const assignedAmount = flying + waiting + (whole ? starting : 0);
    if (assignedAmount === 0) {
      await deleteAsteroidAssignment(tx, id);
    } else if (waiting !== group.waitingAmount) {
      const recallRequestedAmount = group.recallRequestedAmount - recalled;
      await updateAsteroidAssignment(tx, id, {
        assignedAmount,
        waitingAmount: waiting,
        recallRequestedAmount: Math.min(recallRequestedAmount, assignedAmount),
        ...(recallRequestedAmount === 0 ? { recallRequestedAt: null } : {}),
        ...(whole ? { status: 'traveling_to_asteroid' as const } : {}),
      });
    }
    if (!exhausted) continue;
    const resourceKey = largestResource(
      Object.fromEntries(
        (await listAsteroidVeins(tx, asteroidId, visibleResources)).map((vein) => [
          vein.resourceKey,
          vein.initialAmount,
        ])
      )
    );
    await clearIfMinedOut(tx, asteroidId, context.now);
    const rerouted = await assignIdleMiners(
      tx,
      { stationId, spacecraftKey, amount: idle, resourceKey, departedAt: context.now },
      context
    );
    if (rerouted) events.push(rerouted);
  }
  return events;
}
