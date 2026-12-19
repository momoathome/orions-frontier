import { formatCountdown } from '../../shared/lib/format.js';
import { resourceName } from '../../shared/lib/resources.js';
import type { StationSection } from '../station/index.js';
import type { AlertTone } from './store.js';

/** What the rail needs to know about one own station. */
export interface StationStatus {
  id: string;
  name: string;
  /** Soonest incoming attack, if any. */
  attackAt: number | null;
  attacks: number;
  idleMiners: number;
  storage: { fill: number; resourceKey: string | null };
  freeBuildSlots: number;
}

export interface AttentionItem {
  key: 'attack' | 'idle' | 'storage' | 'build' | 'research';
  tone: AlertTone;
  title: string;
  detail: string;
  badge: string;
  /** Where a click goes: the worst station, or null for the research view. */
  stationId: string | null;
  section: StationSection | null;
}

export const STORAGE_FULL = 0.9;

const where = (list: { name: string }[]) =>
  list.length === 1 ? (list[0]?.name ?? '') : `${list[0]?.name ?? ''} and ${list.length - 1} more`;

/**
 * Only what needs the player, one line per kind across all stations, worst first: attacks,
 * idle miners, full storage, free build slots, a free research slot.
 */
export function attentionItems(
  stations: readonly StationStatus[],
  research: { free: number; running: number; slots: number },
  now: number
): AttentionItem[] {
  const items: AttentionItem[] = [];

  const attacked = stations
    .filter((s) => s.attackAt !== null)
    .sort((a, b) => (a.attackAt ?? 0) - (b.attackAt ?? 0));
  const first = attacked[0];
  const attackTotal = attacked.reduce((sum, s) => sum + s.attacks, 0);
  if (first?.attackAt != null)
    items.push({
      key: 'attack',
      tone: 'danger',
      title: attackTotal === 1 ? 'Incoming attack' : `${attackTotal} incoming attacks`,
      detail: where(attacked),
      badge: formatCountdown(first.attackAt, now),
      stationId: first.id,
      section: 'defense',
    });

  const idle = stations.filter((s) => s.idleMiners > 0).sort((a, b) => b.idleMiners - a.idleMiners);
  const idleTotal = idle.reduce((sum, s) => sum + s.idleMiners, 0);
  if (idle[0])
    items.push({
      key: 'idle',
      tone: 'warning',
      title: `${idleTotal} ${idleTotal === 1 ? 'miner' : 'miners'} idle`,
      detail: idle.length === 1 ? `At ${idle[0].name}` : where(idle),
      badge: String(idleTotal),
      stationId: idle[0].id,
      section: 'logistics',
    });

  const full = stations
    .filter((s) => s.storage.fill >= STORAGE_FULL)
    .sort((a, b) => b.storage.fill - a.storage.fill);
  if (full[0])
    items.push({
      key: 'storage',
      tone: 'warning',
      title: full[0].storage.fill >= 1 ? 'Storage full' : 'Storage almost full',
      detail:
        full.length === 1 && full[0].storage.resourceKey
          ? `${resourceName(full[0].storage.resourceKey)} at ${full[0].name}`
          : where(full),
      badge: `${Math.round(Math.min(1, full[0].storage.fill) * 100)}%`,
      stationId: full[0].id,
      section: 'buildings',
    });

  const free = stations
    .filter((s) => s.freeBuildSlots > 0)
    .sort((a, b) => b.freeBuildSlots - a.freeBuildSlots);
  const freeTotal = free.reduce((sum, s) => sum + s.freeBuildSlots, 0);
  if (free[0])
    items.push({
      key: 'build',
      tone: 'info',
      title: `${freeTotal} build ${freeTotal === 1 ? 'slot' : 'slots'} free`,
      detail: where(free),
      badge: String(freeTotal),
      stationId: free[0].id,
      section: 'buildings',
    });

  if (research.free > 0)
    items.push({
      key: 'research',
      tone: 'info',
      title: research.free === 1 ? 'Research slot free' : `${research.free} research slots free`,
      detail: `${research.running} of ${research.slots} running`,
      badge: String(research.free),
      stationId: null,
      section: null,
    });

  return items;
}

export interface UpcomingEvent {
  key: string;
  at: number;
  title: string;
  stationId: string | null;
  tone: 'attack' | 'build' | 'research' | 'fleet' | 'storage';
}

/** Events inside the look-ahead window, soonest first, at most `limit`, plus how many were cut. */
export function upcoming(
  events: readonly UpcomingEvent[],
  now: number,
  hours: number,
  limit: number
): { shown: UpcomingEvent[]; more: number } {
  const inside = events
    .filter((event) => event.at > now && event.at <= now + hours * 3_600_000)
    .sort((a, b) => a.at - b.at);
  return { shown: inside.slice(0, limit), more: Math.max(0, inside.length - limit) };
}
