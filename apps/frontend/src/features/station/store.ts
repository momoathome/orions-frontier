import { reactive } from 'vue';
import { calculateConstructionSpeedBonus, durationFactor } from '@orions-frontier/game-config';
import {
  getCostShortfall,
  QUEUE_LIMIT,
  summarizeStationIncome,
  type AsteroidDetail,
  type BuildingKey,
  type ResourceMap,
  type BuildSlots,
  type ResourceSearchResponse,
  type Station,
  type StationIncome,
  type StationBuildingWithDefinition,
  type StationBuildingsResponse,
  type StationMiningAssignment,
  type StationMiningAssignmentsResponse,
  type StationSpacecraftsResponse,
  type UserResourceSummary,
} from '@orions-frontier/shared';
import { ApiError, apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { guarded, live } from '../../shared/lib/live.js';
import { useResearchStore } from '../research/index.js';

export interface StationDetail {
  resources: UserResourceSummary | null;
  buildings: StationBuildingWithDefinition[];
  buildSlots: BuildSlots | null;
  fleet: StationSpacecraftsResponse | null;
  income: StationIncome | null;
  assignments: StationMiningAssignment[];
}

export const stationSections = ['overview', 'buildings', 'fleet', 'defense', 'logistics'] as const;
export type StationSection = (typeof stationSections)[number];
export const stationSectionLabels: Record<StationSection, string> = {
  overview: 'Overview',
  buildings: 'Buildings',
  fleet: 'Fleet',
  defense: 'Defense',
  logistics: 'Logistics',
};

interface StationState {
  stations: Station[];
  details: Record<string, StationDetail>;
  /** Scanner range holds a wreck or debris field with something left. */
  salvageInRange: boolean;
  /** The building the Buildings tab scrolls to and marks next; the tab clears it. */
  focusBuilding: BuildingKey | null;
  /** A station section to open from a place without its own way there; the map clears it. */
  openRequest: { stationId: string; section: StationSection } | null;
  /** The ship whose card the Fleet tab opens next; the tab clears it. */
  focusShip: string | null;
}

const state = reactive<StationState>({
  stations: [],
  details: {},
  salvageInRange: false,
  focusBuilding: null,
  openRequest: null,
  focusShip: null,
});
const research = useResearchStore();

const stationName = (id: string) => state.stations.find((s) => s.id === id)?.name ?? 'Station';

// known-limit: one asteroid request per mined asteroid; add a station income endpoint if stations
// regularly mine more than a handful of asteroids.
async function loadStationIncome(
  id: string
): Promise<{ income: StationIncome; assignments: StationMiningAssignment[] }> {
  const { assignments } = await apiClient.get<StationMiningAssignmentsResponse>(
    `/stations/${id}/mining-assignments`
  );
  const asteroidIds = [...new Set(assignments.map((assignment) => assignment.asteroidId))];
  // A depleted asteroid answers 404 while its miners are still out; it yields nothing.
  const asteroids = await Promise.all(
    asteroidIds.map((asteroidId) =>
      apiClient.get<AsteroidDetail>(`/asteroids/${asteroidId}`).catch((cause: unknown) => {
        if (cause instanceof ApiError && cause.status === 404) return null;
        throw cause;
      })
    )
  );
  const found = asteroids.filter((asteroid) => asteroid !== null);
  return { income: summarizeStationIncome(id, found, research.modifiers.yield), assignments };
}

// Overlapping refreshes of one station: only the latest request may write its detail.
const stationRequests: Record<string, number> = {};
// Resources pushed while a load was in flight; its older response must not overwrite them.
const pushedDuringLoad: Record<string, { request: number; resources: ResourceMap }> = {};

async function loadStationDetail(id: string): Promise<void> {
  const request = (stationRequests[id] = (stationRequests[id] ?? 0) + 1);
  let miningError: unknown = null;
  const [resources, buildings, fleet, mining] = await Promise.all([
    apiClient.get<UserResourceSummary>('/me/resources', { params: { stationId: id } }),
    apiClient.get<StationBuildingsResponse>(`/stations/${id}/buildings`),
    apiClient.get<StationSpacecraftsResponse>(`/stations/${id}/spacecrafts`),
    // One asteroid that fails to load must not hold back new ships and buildings.
    loadStationIncome(id).catch((cause: unknown) => {
      miningError = cause;
      return null;
    }),
  ]);
  if (request !== stationRequests[id]) return;
  const pushed = pushedDuringLoad[id];
  if (pushed?.request === request)
    resources.resources = { ...resources.resources, ...pushed.resources };
  state.details[id] = {
    resources,
    buildings: buildings.buildings,
    buildSlots: buildings.buildSlots,
    fleet,
    income: mining?.income ?? state.details[id]?.income ?? null,
    assignments: mining?.assignments ?? state.details[id]?.assignments ?? [],
  };
  // Still counts as a failed load, so that it is tried again.
  if (!mining) throw miningError;
}

const FIRST_RETRY_MS = 10_000;
const MAX_RETRY_MS = 5 * 60_000;
/** Failed loads in a row per station and the timer of the next attempt. */
const retries = new Map<string, { failures: number; timer: number }>();
let started = false;

/** Loads one station; a failed load is tried again after 10 s, 20 s, 40 s … up to 5 min. */
async function refreshStation(id: string): Promise<void> {
  const load = loadStationDetail(id);
  const request = stationRequests[id];
  const loaded = await guarded(() => load);
  // A newer load decides whether another attempt is needed.
  if (request !== stationRequests[id]) return;
  const failures = loaded ? 0 : (retries.get(id)?.failures ?? 0) + 1;
  clearTimeout(retries.get(id)?.timer);
  retries.delete(id);
  if (loaded || !started) return;
  const delay = Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** (failures - 1));
  const timer = window.setTimeout(() => {
    // A lost station has nothing left to load.
    if (state.stations.some((station) => station.id === id)) void refreshStation(id);
  }, delay);
  retries.set(id, { failures, timer });
}
let latestStations: Promise<Station[]> = Promise.resolve([]);
const refreshStations = () =>
  guarded(async () => {
    let request = (latestStations = apiClient.get<Station[]>('/stations'));
    let stations = await request;
    // A newer request wins; callers such as `stationsLoaded` wait for it instead of resolving empty.
    while (request !== latestStations) stations = await (request = latestStations);
    state.stations = stations;
  });

/** False if the list could not be loaded, which is not the same as having no station. */
let stationsLoaded: Promise<boolean> = Promise.resolve(false);

/**
 * Loads the station list and keeps stations current on their own events. Station details load
 * through the overview, which also reloads everything after ticks and reconnects.
 */
function start(): () => void {
  started = true;
  stationsLoaded = refreshStations();
  const unsubscribers = [
    wsClient.on('resources_updated', ({ stationId, resources }) => {
      const request = stationRequests[stationId] ?? 0;
      const earlier = pushedDuringLoad[stationId];
      pushedDuringLoad[stationId] = {
        request,
        resources:
          earlier?.request === request ? { ...earlier.resources, ...resources } : resources,
      };
      const detail = state.details[stationId];
      if (detail?.resources)
        detail.resources.resources = { ...detail.resources.resources, ...resources };
    }),
    // Scanner upgrades change the station list's scanner range.
    wsClient.on('building_upgrade_completed', ({ stationId }) => {
      void refreshStations();
      void refreshStation(stationId);
    }),
    wsClient.on('stations_changed', () => void refreshStations()),
    wsClient.on('defense_upgrade_completed', ({ stationId }) => void refreshStation(stationId)),
    wsClient.on('spacecraft_build_completed', ({ stationId }) => void refreshStation(stationId)),
  ];
  return () => {
    started = false;
    for (const { timer } of retries.values()) clearTimeout(timer);
    retries.clear();
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

/** Running building upgrades and spacecraft orders of one station; research is account-wide. */
function stationQueue(id: string): { count: number; nextEndsAt: number | null } {
  const detail = state.details[id];
  const endsAt = [
    ...(detail?.buildings ?? []).flatMap((b) =>
      b.isUpgrading && b.upgradeEndsAt ? [Date.parse(b.upgradeEndsAt)] : []
    ),
    ...(detail?.fleet?.spacecrafts ?? []).flatMap((s) =>
      s.buildOrders.map((order) => Date.parse(order.endsAt))
    ),
  ].filter((time) => time > live.now);
  const queued = detail?.buildSlots?.queue.length ?? 0;
  return { count: endsAt.length + queued, nextEndsAt: endsAt.length ? Math.min(...endsAt) : null };
}

const dockedSalvagers = (id: string) =>
  (state.details[id]?.fleet?.spacecrafts ?? []).reduce(
    (total, s) => (s.definition.role === 'salvager' ? total + s.amount - s.lockedAmount : total),
    0
  );

const hasDockedSalvagers = () => state.stations.some((s) => dockedSalvagers(s.id) > 0);

let salvageRequest = 0;
/** Looks for something to salvage; without a docked salvager nobody needs the answer. */
const refreshSalvage = () =>
  guarded(async () => {
    const origin = state.stations[0];
    const request = ++salvageRequest;
    if (!origin || !hasDockedSalvagers()) {
      state.salvageInRange = false;
      return;
    }
    const { hits } = await apiClient.get<ResourceSearchResponse>('/world/resource-search', {
      params: { resource: 'wreck', x: origin.x, y: origin.y },
    });
    if (request === salvageRequest) state.salvageInRange = hits.length > 0;
  });

function stationFleet(id: string): {
  total: number;
  idle: number;
  idleMiners: number;
  /** Only while there is something to salvage: wrecks and debris are not always around. */
  idleSalvagers: number;
} {
  const ships = state.details[id]?.fleet?.spacecrafts ?? [];
  const sum = (pick: (s: (typeof ships)[number]) => number) =>
    ships.reduce((total, s) => total + pick(s), 0);
  return {
    total: sum((s) => s.amount),
    idle: sum((s) => s.amount - s.lockedAmount),
    idleMiners: sum((s) =>
      s.definition.role === 'miner' && s.definition.miningRate > 0 ? s.amount - s.lockedAmount : 0
    ),
    idleSalvagers: state.salvageInRange ? dockedSalvagers(id) : 0,
  };
}

/** Highest fill of any resource relative to the shared storage cap, 0..1. */
function stationStorage(id: string): { fill: number; resourceKey: string | null } {
  const summary = state.details[id]?.resources;
  if (!summary || summary.storageCapacity <= 0) return { fill: 0, resourceKey: null };
  let best: { fill: number; resourceKey: string | null } = { fill: 0, resourceKey: null };
  for (const [key, amount] of Object.entries(summary.resources)) {
    const fill = amount / summary.storageCapacity;
    if (fill > best.fill) best = { fill, resourceKey: key };
  }
  return best;
}

/** Factor on building upgrade times: Core and Construction Robotics add up, with the server floor. */
function upgradeTimeFactor(id: string): number {
  const core = state.details[id]?.buildings.find((b) => b.definition.key === 'core')?.level ?? 1;
  return durationFactor(
    calculateConstructionSpeedBonus(core) + research.modifiers.constructionBonus
  );
}

/** Unknown slots count as free; the server checks again on start. */
function hasFreeBuildSlot(id: string): boolean {
  const slots = state.details[id]?.buildSlots;
  return !slots || slots.used < slots.total;
}

/** Whether a new level starts at once; otherwise it waits in the station queue. */
function startsNow(
  id: string,
  item: { isUpgrading: boolean; level: number; queuedLevel: number }
): boolean {
  return hasFreeBuildSlot(id) && !item.isUpgrading && item.queuedLevel === item.level;
}

function queueFull(id: string): boolean {
  return (state.details[id]?.buildSlots?.queue.length ?? 0) >= QUEUE_LIMIT;
}

/** Upgrades the station could start right now: paid for, a build slot free and nothing queued. */
function affordableUpgrades(id: string): StationBuildingWithDefinition[] {
  const detail = state.details[id];
  if (!detail?.resources || !hasFreeBuildSlot(id) || detail.buildSlots?.queue.length) return [];
  const { resources, rates } = detail.resources;
  return detail.buildings.filter(
    (b) =>
      startsNow(id, b) &&
      b.level < b.definition.maxLevel &&
      getCostShortfall(b.upgradeCosts, resources, rates).missing.length === 0
  );
}

const stationStore = reactive({
  state,
  start,
  stationsLoaded: () => stationsLoaded,
  refreshStation,
  refreshStations,
  hasDockedSalvagers,
  refreshSalvage,
  stationName,
  stationQueue,
  startsNow,
  queueFull,
  upgradeTimeFactor,
  affordableUpgrades,
  stationFleet,
  stationStorage,
});

export const useStationStore = () => stationStore;
