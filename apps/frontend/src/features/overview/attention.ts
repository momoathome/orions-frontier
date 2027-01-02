import { resourceName } from '../../shared/lib/resources.js';
import type { StationSection } from '../station/index.js';

/** What the rail needs to know about one own station. */
export interface StationStatus {
  id: string;
  name: string;
  /** Arrival times of incoming attacks, soonest first. */
  attacks: number[];
  idleMiners: number;
  /** Zero while nothing in scanner range can be salvaged. */
  idleSalvagers: number;
  storage: { fill: number; resourceKey: string | null };
  freeBuildSlots: number;
}

export interface StationTask {
  key: 'idle' | 'salvage' | 'storage' | 'build';
  title: string;
  /** What a click leads to: "Assign". */
  action: string;
  section: StationSection;
}

const STORAGE_FULL = 0.9;

/** What the player can do at a station now, worst first; attacks are listed on their own. */
export function stationTasks(station: StationStatus): StationTask[] {
  const tasks: StationTask[] = [];
  const { idleMiners, idleSalvagers, storage, freeBuildSlots } = station;
  if (idleMiners > 0)
    tasks.push({
      key: 'idle',
      title: `${idleMiners} ${idleMiners === 1 ? 'miner' : 'miners'} idle`,
      action: 'Assign',
      section: 'logistics',
    });
  if (idleSalvagers > 0)
    tasks.push({
      key: 'salvage',
      title: `${idleSalvagers} ${idleSalvagers === 1 ? 'salvager' : 'salvagers'} idle`,
      action: 'Assign',
      section: 'logistics',
    });
  if (storage.fill >= STORAGE_FULL) {
    const name = storage.resourceKey ? `${resourceName(storage.resourceKey)} storage` : 'Storage';
    tasks.push({
      key: 'storage',
      title: storage.fill >= 1 ? `${name} full` : `${name} ${Math.floor(storage.fill * 100)}%`,
      action: 'Upgrade',
      section: 'buildings',
    });
  }
  if (freeBuildSlots > 0)
    tasks.push({
      key: 'build',
      title: freeBuildSlots === 1 ? 'Build slot free' : `${freeBuildSlots} build slots free`,
      action: 'Build',
      section: 'buildings',
    });
  return tasks;
}

/** Every station with its tasks, the one with the most to do first; ties keep the given order. */
export const stationsByTasks = <T extends StationStatus>(stations: readonly T[]) =>
  stations
    .map((station) => ({ station, tasks: stationTasks(station) }))
    .sort((a, b) => b.tasks.length - a.tasks.length);

/** The stations with incoming attacks, soonest arrival first. */
export const attackedStations = <T extends StationStatus>(stations: readonly T[]): T[] =>
  stations
    .filter((station) => station.attacks.length > 0)
    .sort((a, b) => (a.attacks[0] ?? 0) - (b.attacks[0] ?? 0));

export interface UpcomingEvent {
  key: string;
  at: number;
  title: string;
  stationId: string | null;
  tone: 'build' | 'research' | 'fleet' | 'storage';
}

/** Events that are still to come, soonest first; an event without a valid time is left out. */
export const upcoming = (events: readonly UpcomingEvent[], now: number): UpcomingEvent[] =>
  events.filter((event) => event.at > now).sort((a, b) => a.at - b.at);
