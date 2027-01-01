import {
  getBuilding,
  getDefenseUpgrade,
  getResearchDefinition,
  getSpacecraft,
} from '@orions-frontier/game-config';
import {
  buildingKeys,
  defenseUpgradeKeys,
  entriesOf,
  isOneOf,
  type LogbookEntry,
  type ResourceMap,
} from '@orions-frontier/shared';
import type { StationSection } from '../station/index.js';

/** Lines of one kind of work at one station, with the place where the player goes on. */
export interface ReportRow {
  key: string;
  label: string;
  detail: string;
  /** Null for account-wide research. */
  stationId: string | null;
  section: StationSection | null;
}

interface Work {
  label: string;
  section: StationSection | null;
  /** The same name again raises its level, or adds to its number of ships. */
  name: string;
  level?: number;
  amount?: number;
}

function workOf(entry: LogbookEntry): Work | null {
  switch (entry.type) {
    case 'building_completed': {
      const key = entry.data?.buildingKey;
      return {
        label: 'Construction',
        section: 'buildings',
        name: key && isOneOf(buildingKeys, key) ? getBuilding(key).name : entry.summary,
        ...(entry.data && { level: entry.data.newLevel }),
      };
    }
    case 'defense_completed': {
      const key = entry.data?.defenseKey;
      return {
        label: 'Defense',
        section: 'defense',
        name: key && isOneOf(defenseUpgradeKeys, key) ? getDefenseUpgrade(key).name : entry.summary,
        ...(entry.data && { level: entry.data.newLevel }),
      };
    }
    case 'spacecraft_completed':
      return {
        label: 'Shipyard',
        section: 'fleet',
        name: entry.data
          ? (getSpacecraft(entry.data.spacecraftKey)?.name ?? entry.data.spacecraftKey)
          : entry.summary,
        ...(entry.data && { amount: entry.data.amount }),
      };
    case 'research_completed':
      return {
        label: 'Research',
        section: null,
        name: entry.data
          ? (getResearchDefinition(entry.data.technologyKey)?.name ?? entry.data.technologyKey)
          : entry.summary,
        ...(entry.data && { level: entry.data.newLevel }),
      };
    case 'world_mission_completed':
      return { label: 'Frontier', section: 'overview', name: entry.summary };
    case 'colony_established':
      return { label: 'Colony', section: 'overview', name: entry.summary };
    case 'station_changed_by_operator':
    case 'operator_grant':
    case 'flight_ended_by_operator':
      return { label: 'Operator', section: 'overview', name: entry.summary };
    default:
      return null;
  }
}

/** Finished work, one row per kind and station: "Core 5, Warehouse 6" or "3× Mole". */
export function finishedRows(entries: readonly LogbookEntry[]): ReportRow[] {
  const groups = new Map<string, { row: ReportRow; work: Map<string, Work> }>();
  for (const entry of entries) {
    const work = workOf(entry);
    if (!work) continue;
    const stationId = work.section ? entry.stationId : null;
    const key = `${work.label}:${stationId ?? ''}`;
    const group = groups.get(key) ?? {
      row: { key, label: work.label, detail: '', stationId, section: work.section },
      work: new Map<string, Work>(),
    };
    groups.set(key, group);
    const known = group.work.get(work.name);
    if (!known) group.work.set(work.name, work);
    else {
      if (work.level !== undefined) known.level = Math.max(known.level ?? 0, work.level);
      if (work.amount !== undefined) known.amount = (known.amount ?? 0) + work.amount;
    }
  }
  return [...groups.values()].map(({ row, work }) => ({
    ...row,
    detail: [...work.values()]
      .map(({ name, level, amount }) =>
        level !== undefined
          ? `${name} ${level}`
          : amount !== undefined
            ? `${amount}× ${name}`
            : name
      )
      .join(', '),
  }));
}

/** Work that stopped and waits for the player. Miners sent home count once per station. */
export function stalledRows(entries: readonly LogbookEntry[]): ReportRow[] {
  const rows = new Map<string, ReportRow>();
  for (const entry of entries) {
    if (entry.type !== 'queue_job_dropped' && entry.type !== 'storage_full') continue;
    const mining = entry.type === 'storage_full';
    const research = !mining && entry.data?.kind === 'research';
    const key = mining ? `mining:${entry.stationId ?? ''}` : entry.id;
    if (rows.has(key)) continue;
    rows.set(key, {
      key,
      label: mining ? 'Mining' : 'Queue',
      detail: entry.summary,
      stationId: research ? null : entry.stationId,
      section: mining
        ? 'logistics'
        : research
          ? null
          : entry.data?.kind === 'defense'
            ? 'defense'
            : 'buildings',
    });
  }
  return [...rows.values()];
}

/** Attacks on the player first, then their own; each newest first. */
export const battles = (entries: readonly LogbookEntry[]): LogbookEntry[] => [
  ...entries.filter((entry) => entry.type === 'combat_defended'),
  ...entries.filter((entry) => entry.type === 'combat_resolved'),
];

export const costsOf = (resources: ResourceMap) =>
  entriesOf(resources).map(([resourceKey, amount]) => ({ resourceKey, amount }));
