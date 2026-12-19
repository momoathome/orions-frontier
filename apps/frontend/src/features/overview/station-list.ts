import type { AlertTone } from './store.js';

export type StationFilter = 'all' | 'attention' | 'free-slot';

export interface StationListRow {
  name: string;
  tones: AlertTone[];
  freeSlot: boolean;
}

const WEIGHT: Record<AlertTone, number> = { danger: 100, warning: 10, info: 1 };
const urgency = (row: StationListRow) => row.tones.reduce((sum, tone) => sum + WEIGHT[tone], 0);

/** Stations matching the search and filter, most urgent first; ties keep the given order. */
export function pickStations<T extends StationListRow>(
  rows: T[],
  query: string,
  filter: StationFilter
): T[] {
  const needle = query.trim().toLowerCase();
  return rows
    .filter((row) => !needle || row.name.toLowerCase().includes(needle))
    .filter((row) =>
      filter === 'attention' ? row.tones.length > 0 : filter === 'free-slot' ? row.freeSlot : true
    )
    .sort((a, b) => urgency(b) - urgency(a));
}
