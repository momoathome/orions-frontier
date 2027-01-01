import { entriesOf, type ContractTarget, type ResourceKey } from '@orions-frontier/shared';
import type { PlaytestCompletionEvent } from '../../lib/completion-events.js';
import type { Tx } from '../../lib/db/index.js';
import {
  listRunningContractsForUpdate,
  setContractProgress,
} from './repositories/user-contracts.js';

/** Settled work that a contract may ask for; `stationId` is null for research. */
export type ContractWork = { userId: string } & (
  | { kind: 'mined'; resourceKey: ResourceKey; amount: number }
  | { kind: 'level'; stationId: string | null; key: string; level: number }
  | { kind: 'built'; spacecraftKey: string; amount: number }
);

/** Only what arrived in storage counts as mined, and nothing from wrecks. */
export function contractWorkOf(event: PlaytestCompletionEvent): ContractWork[] {
  const { userId, stationId } = event;
  switch (event.type) {
    case 'mining_delivery_completed':
      return event.wreckName === null
        ? entriesOf(event.credited)
            .filter(([, amount]) => amount > 0)
            .map(([resourceKey, amount]) => ({ kind: 'mined', userId, resourceKey, amount }))
        : [];
    case 'building_completed':
      return [{ kind: 'level', userId, stationId, key: event.buildingKey, level: event.newLevel }];
    case 'defense_completed':
      return [{ kind: 'level', userId, stationId, key: event.defenseKey, level: event.newLevel }];
    case 'research_completed':
      return [
        {
          kind: 'level',
          userId,
          stationId: null,
          key: event.technologyKey,
          level: event.newLevel,
        },
      ];
    default:
      return [];
  }
}

/** What `work` adds to a contract: units, levels or ships. */
export function workToward(target: ContractTarget, work: ContractWork): number {
  switch (target.kind) {
    case 'mining':
      return work.kind === 'mined' && work.resourceKey === target.resourceKey ? work.amount : 0;
    case 'shipyard':
      return work.kind === 'built' && work.spacecraftKey === target.spacecraftKey ? work.amount : 0;
    case 'research':
      return work.kind === 'level' &&
        work.stationId === null &&
        work.key === target.key &&
        work.level > target.fromLevel &&
        work.level <= target.toLevel
        ? 1
        : 0;
    case 'building':
    case 'defense':
      return work.kind === 'level' &&
        work.stationId === target.stationId &&
        work.level <= target.toLevel &&
        target.upgrades.some(({ key, fromLevel }) => key === work.key && work.level > fromLevel)
        ? 1
        : 0;
  }
}

/**
 * Adds `work` that was due at `at` to the running contracts of its players, in the transaction that
 * settles it. Mining and ships from before the contract was accepted do not count. A level does:
 * accepting counts the levels already there, and this one was not settled yet.
 */
export async function recordContractWork(
  tx: Tx,
  at: Date,
  work: readonly ContractWork[]
): Promise<void> {
  if (work.length === 0) return;
  const userIds = [...new Set(work.map(({ userId }) => userId))];
  for (const contract of await listRunningContractsForUpdate(tx, userIds, at)) {
    const { id, userId, target, needed, progress, acceptedAt } = contract;
    const early = acceptedAt !== null && at < acceptedAt;
    const added = work
      .filter((done) => done.userId === userId && (done.kind === 'level' || !early))
      .reduce((sum, done) => sum + workToward(target, done), 0);
    if (added === 0) continue;
    const now = Math.min(needed, progress + added);
    await setContractProgress(tx, id, now, now >= needed ? at : null);
  }
}
