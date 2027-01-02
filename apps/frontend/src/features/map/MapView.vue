<script setup lang="ts">
import { computed, nextTick, ref, watch, onMounted, onUnmounted, useTemplateRef } from 'vue';
import { AchievementsWindow, CelebrationHost, useAchievementStore } from '../achievements/index.js';
import { AnnouncementBanner, NewsWindow, useAnnouncementStore } from '../announcements/index.js';
import { useAuthStore } from '../auth/index.js';
import { CombatReportDetail, TargetStationPanel, useCombatStore } from '../combat/index.js';
import { FeedbackWindow, useFeedbackStore } from '../feedback/index.js';
import { LogbookWindow, useLogbookStore } from '../logbook/index.js';
import { MessagesWindow, useMessagesStore } from '../messages/index.js';
import { AsteroidPanel } from '../mining/index.js';
import { MissionLaunchModal, type MissionLaunch } from '../missions/index.js';
import { targetFromQuery, useNotificationStore } from '../notifications/index.js';
import { useOnboardingStore } from '../onboarding/index.js';
import {
  attentionPrefs,
  SituationPanel,
  StationPanel,
  TopHud,
  useOverviewStore,
} from '../overview/index.js';
import { RankingWindow } from '../ranking/index.js';
import {
  AllianceTab,
  RELATION_LABEL,
  StationDiplomacy,
  useAllianceStore,
} from '../alliance/index.js';
import { ResearchDetail, ResearchTree, useResearchStore } from '../research/index.js';
import { FoundStationForm, useStationStore, type StationSection } from '../station/index.js';
import UiModal from '../../shared/ui/UiModal.vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { wsClient } from '../../shared/api/ws-client';
import { debounced } from '../../shared/lib/debounce';
import { timeLapse } from '../../shared/lib/live.js';
import AdminMenu from './AdminMenu.vue';
import BattleReplayBar from './BattleReplayBar.vue';
import ResourcePicker from './ResourcePicker.vue';
import SettingsWindow from './SettingsWindow.vue';
import { positionFromQuery } from './position-query.js';
import { CHUNK_SIZE } from './world/constants.js';
import {
  asteroidName,
  type AdminWreck,
  type BuildingKey,
  type NotificationTarget,
  type ResourceKey,
  type ResourceSearchResponse,
  type ResourceSearchSort,
  type ScannerCircle,
  type WorldChunkResponse,
} from '@orions-frontier/shared';
import { resourceColor, resourceName } from '../../shared/lib/resources';
import { WorldRenderer } from './world/WorldRenderer.js';
import type { StationInfo, AssignedAsteroid, IncomingAttack } from './world/WorldRenderer.js';
import type { ActiveMovement } from './world/TripLayer.js';
import type { ReplayState } from './world/battle-player.js';
import type {
  SectorMapResponse,
  Station,
  VisibleCombat,
  VisibleStation,
  VisibleWorldMovement,
} from '@orions-frontier/shared';

type SelectedEntity =
  { type: 'asteroid'; id: string } | { type: 'station'; station: VisibleStation };
const selectedEntity = ref<SelectedEntity | null>(null);
const sectorMap = ref<SectorMapResponse | null>(null);
const missionLaunch = ref<MissionLaunch | null>(null);
const deselect = () => (selectedEntity.value = null);
const auth = useAuthStore();
const canBypassScanner = computed(() => auth.user?.role === 'admin');
const scannerBypass = ref(localStorage.getItem('dev_scanner_bypass') === 'true');

const stationId = ref<string | null>(null);
const stationPanelOpen = ref(false);
const stationSection = ref<StationSection>('overview');
const detailOpen = computed(
  () => (stationPanelOpen.value && stationId.value !== null) || selectedEntity.value !== null
);
const accountModal = ref<
  | 'logbook'
  | 'ranking'
  | 'alliance'
  | 'achievements'
  | 'news'
  | 'feedback'
  | 'settings'
  | 'battle'
  | null
>(null);
/** Something is typed in the alliance window; a new window starts without. */
const allianceDirty = ref(false);
watch(accountModal, () => (allianceDirty.value = false));
/** The report a notification opened. */
const battleId = ref('');
const overview = useOverviewStore();
const stopOverview = overview.start();
const stopAnnouncements = useAnnouncementStore().start();
const stopFeedback = useFeedbackStore().start();
const stationStore = useStationStore();
const logbook = useLogbookStore();
const messages = useMessagesStore();
// An envelope in the ranking or alliance window swaps that window for the inbox.
watch(
  () => messages.state.viewOpen,
  (open) => {
    if (open) accountModal.value = null;
  }
);
// The research view is account-wide; chips in any panel open it through the store.
const research = useResearchStore();
const onboarding = useOnboardingStore();
const stopResearch = research.start();
const researchSelected = ref<string | null>(null);
const isDragging = ref(false);
const hoveringEntity = ref(false);
const needsStation = ref(false);
// Stations could not be loaded: not the same as having none, so never offer the founding form.
const unreachable = ref(false);
const reload = () => {
  window.location.reload();
};
// Set by onUnmounted; every await in onMounted checks it before touching the renderer.
let disposed = false;
// A call, so TypeScript does not treat the flag as constant across awaits.
const isDisposed = () => disposed;

const toStationInfo = (station: Station): StationInfo => ({
  id: station.id,
  x: station.x,
  y: station.y,
  name: station.name,
  scannerRange: station.scannerRange,
  visualProfile: station.visualProfile,
});
const ownStations = computed(() => stationStore.state.stations.map(toStationInfo));
const combatStore = useCombatStore();
const allianceStore = useAllianceStore();
/** A settled mission's sector or colony loads within this time and then starts its animation. */
const MISSION_EVENT_MS = 2_500;
let missionSettledAt = -Infinity;
// Not over a battle, a discovery or a founding, and the logbook first: it may open the summary of
// the time away.
const stopAchievements = useAchievementStore().start(
  () =>
    stationId.value !== null &&
    logbook.state.loaded &&
    combatStore.state.watched === null &&
    performance.now() - missionSettledAt > MISSION_EVENT_MS &&
    !renderer?.playingEvent
);
const myAllianceTag = computed(() => allianceStore.state.mine?.alliance?.tag ?? null);
/** Active diplomacy with the alliance that owns the selected station. */
const targetRelation = computed(() => {
  const entity = selectedEntity.value;
  const kind =
    entity?.type === 'station' ? allianceStore.relationTo(entity.station.allianceTag) : null;
  return kind && { kind, label: RELATION_LABEL[kind] };
});
const incomingAttacks = computed((): IncomingAttack[] =>
  // Attacks on the own stations and, shared by the alliance, on the members' stations.
  combatStore.state.combats.flatMap((report) => {
    if (report.status !== 'traveling' || report.side !== 'defender') return [];
    return [
      {
        id: report.id,
        x: report.defender.x,
        y: report.defender.y,
        arrivesAt: new Date(report.arrivesAt).getTime(),
        from: report.attacker && { x: report.attacker.x, y: report.attacker.y },
      },
    ];
  })
);
watch(incomingAttacks, (attacks) => renderer?.setIncomingAttacks(attacks));
const stationInfo = computed(
  () => stationStore.state.stations.find((station) => station.id === stationId.value) ?? null
);

// "Watch battle" in a report: the windows close and the map plays it.
const replay = ref<ReplayState | null>(null);
watch(
  () => combatStore.state.watched,
  (report) => {
    if (!report) {
      renderer?.stopReplay();
      return;
    }
    accountModal.value = null;
    stationPanelOpen.value = false;
    deselect();
    renderer?.playReplay(report);
  },
  // After the DOM: on phones the side column makes room first.
  { flush: 'post' }
);

const setReplaySpeed = (speed: 1 | 2) => renderer?.setReplaySpeed(speed);
const skipReplay = () => renderer?.skipReplay();
const restartReplay = () => renderer?.restartReplay();

let tripsRequest = 0;
async function loadTrips(): Promise<void> {
  if (!renderer) return;
  const request = ++tripsRequest;
  const range = renderer.getVisibleChunkRange();
  const params = {
    minChunkX: range.minChunkX,
    maxChunkX: range.maxChunkX,
    minChunkY: range.minChunkY,
    maxChunkY: range.maxChunkY,
    scannerBypass: scannerBypass.value,
  };
  // The renderer plays each battle once, so a late or missing answer does no harm.
  void apiClient
    .get<VisibleCombat[]>('/world/combats', { params })
    .then((battles) => renderer?.setBattles(battles))
    .catch(() => undefined);
  try {
    const response = await apiClient.get<VisibleWorldMovement[]>('/world/trips', { params });
    // A newer load (pan, interval, event) may have answered first; never draw older trips over it.
    if (request !== tripsRequest) return;
    renderer.setActiveTrips(
      response.map((movement): ActiveMovement =>
        movement.kind === 'own_trip'
          ? {
              kind: 'own_trip',
              id: movement.id,
              fromX: movement.fromX,
              fromY: movement.fromY,
              toX: movement.toX,
              toY: movement.toY,
              departedAt: new Date(movement.departedAt).getTime(),
              arrivesAt: new Date(movement.arrivesAt).getTime(),
              purpose: movement.purpose,
              groupSize: movement.groupSize,
              warp: movement.warp,
              formation: movement.formation,
              fleet: movement.fleet,
              miningStartedAt: movement.miningStartedAt
                ? new Date(movement.miningStartedAt).getTime()
                : undefined,
            }
          : {
              ...movement,
              observedAt: new Date(movement.observedAt).getTime(),
            }
      )
    );
  } catch {
    // non-fatal
  }
}

/** Draws the active station's mining routes from the station store. */
function drawAssignments(): void {
  if (!renderer || !stationId.value) return;
  const rows = stationStore.state.details[stationId.value]?.assignments ?? [];
  // One marker per asteroid; several assignment rows can share it.
  const asteroids = new Map<string, AssignedAsteroid>();
  for (const row of rows) {
    asteroids.set(row.asteroidId, {
      asteroidId: row.asteroidId,
      x: row.asteroidX,
      y: row.asteroidY,
      size: row.asteroidSize,
    });
  }
  renderer.setAssignedAsteroids([...asteroids.values()]);
}
watch(
  () => (stationId.value ? stationStore.state.details[stationId.value]?.assignments : undefined),
  drawAssignments
);

// Scanner upgrades and new colonies change the scanned area.
watch(
  () => ownStations.value.map((s) => `${s.id}:${s.x}:${s.y}:${s.scannerRange}:${s.name}`).join(),
  () => {
    if (!renderer) return;
    renderer.setScannerStations(ownStations.value);
    renderer.refreshVisibleChunks();
    void loadTrips();
  }
);

// The operator renamed or moved the station the map is drawn around.
watch(stationInfo, (now, before) => {
  if (!renderer || !now || now.id !== before?.id) return;
  const moved = now.x !== before.x || now.y !== before.y;
  if (!moved && now.name === before.name) return;
  renderer.setActiveStation(toStationInfo(now));
  if (moved) focusMap(now.x, now.y);
});

// Alliance radar: members' circles come from the server, the same list it filters the map with.
let alliedScannerKey = '';
async function loadAlliedScanners(): Promise<void> {
  const circles = await apiClient.get<ScannerCircle[]>('/me/scanner-coverage').catch(() => null);
  if (!circles || !renderer) return;
  const allied = circles.filter((circle) => !circle.own);
  const key = allied.map((c) => `${c.stationId}:${c.x}:${c.y}:${c.range}`).join();
  if (key === alliedScannerKey) return;
  alliedScannerKey = key;
  renderer.setAlliedScanners(allied);
  renderer.refreshVisibleChunks();
  void loadTrips();
}
// Joining, leaving or a kick changes the members.
watch(
  () => allianceStore.state.mine?.alliance?.id,
  () => void loadAlliedScanners()
);

// Trips settle one event each; reload once per burst instead of once per trip.
const scheduleMiningRefresh = debounced(loadTrips, 500);
const scheduleChunkRefresh = debounced(() => renderer?.refreshVisibleChunks(), 1000);

function closeAsteroidPanel() {
  deselect();
  scheduleMiningRefresh();
}

function onMiningChanged() {
  scheduleMiningRefresh();
  void overview.refreshTrips();
  if (stationId.value) void stationStore.refreshStation(stationId.value);
}

function onMissionLaunched() {
  onMiningChanged();
  onboarding.scheduleRefresh();
  void loadSectorMap();
  void loadTrips();
}

/** Makes another own station the active one; its details are already in the station store. */
function activateStation(id: string) {
  const station = stationStore.state.stations.find((candidate) => candidate.id === id);
  if (!station || id === stationId.value) return;
  localStorage.setItem('active_station_id', id);
  stationId.value = id;
  missionLaunch.value = null;
  renderer?.setActiveStation(toStationInfo(station));
  // Launch options and distances belong to the station.
  void loadSectorMap();
  if (searchResult.value) void runResourceSearch();
}

/**
 * Opens a station's panel. The map moves to another own station, which becomes active first, and
 * to the active one when it is picked as a whole and not for one of its tabs.
 */
function openStation(id: string, section: StationSection | null) {
  const picked = id !== stationId.value || section === 'overview';
  if (id !== stationId.value) activateStation(id);
  if (picked && stationInfo.value) focusMap(stationInfo.value.x, stationInfo.value.y);
  showStationPanel(section);
}

function showStationPanel(section: StationSection | null) {
  deselect();
  if (section) stationSection.value = section;
  stationPanelOpen.value = true;
}

/** A click on a notification outside the tab. */
function openTarget({ view, id = '' }: NotificationTarget) {
  accountModal.value = null;
  messages.closeView();
  research.closeView();
  if (view === 'station') {
    if (stationStore.state.stations.some((station) => station.id === id))
      openStation(id, 'overview');
  } else if (view === 'battle') {
    battleId.value = id;
    void combatStore.refreshCombats();
    accountModal.value = 'battle';
  } else if (view === 'research') research.openView();
  else if (id) messages.openView({ userId: id, username: '' });
}
const stopNotifications = useNotificationStore().start(openTarget);

const focusMap = (x: number, y: number) => renderer?.focusOn(x, y);

/** The drone mission's **Show**: moves to the nearest sector a drone can explore and lights it up. */
async function showFrontier() {
  if (!sectorMap.value) await loadSectorMap();
  // The server lists the nearest first.
  const target = sectorMap.value?.targets[0];
  if (!target) return;
  deselect();
  stationPanelOpen.value = false;
  // On phones the side column covers the map.
  if (window.matchMedia('(max-width: 639px)').matches) attentionPrefs.collapsed = true;
  await nextTick();
  renderer?.showFrontier(target);
}

function openBuildingFromResearch(key: BuildingKey) {
  stationStore.state.focusBuilding = key;
  openFromResearch('buildings');
}

// The repair button of a combat report, whatever window shows it.
watch(
  () => stationStore.state.openRequest,
  (request) => {
    if (!request) return;
    stationStore.state.openRequest = null;
    accountModal.value = null;
    openStation(request.stationId, request.section);
  }
);

function openShipFromResearch(key: string) {
  stationStore.state.focusShip = key;
  openFromResearch('fleet');
}

function openFromResearch(section: StationSection) {
  research.closeView();
  if (stationId.value) openStation(stationId.value, section);
}

const distanceTo = (asteroid: { x: number; y: number }) =>
  stationInfo.value
    ? Math.round(Math.hypot(asteroid.x - stationInfo.value.x, asteroid.y - stationInfo.value.y))
    : 0;

// Resource search: hits inside scanner coverage, ringed on the map and listed.
// known-limit: a snapshot; it refreshes when picked again, not as hits are mined out.
const searchResource = ref<ResourceKey | 'wreck' | ''>('');
const searchResult = ref<ResourceSearchResponse | null>(null);
const searchError = ref<string | null>(null);

const SEARCH_SORT_KEY = 'resource_search_sort';
const SEARCH_SORTS: readonly { key: ResourceSearchSort; label: string }[] = [
  { key: 'nearest', label: 'Nearest first' },
  { key: 'primary', label: 'Primary first' },
  { key: 'amount', label: 'Most left' },
];
/** Browser-local setting. */
const searchSort = ref<ResourceSearchSort>(
  SEARCH_SORTS.find(({ key }) => key === localStorage.getItem(SEARCH_SORT_KEY))?.key ?? 'nearest'
);
// The wreck search has no single resource that could be the primary one.
const searchSorts = computed(() =>
  SEARCH_SORTS.filter(({ key }) => key !== 'primary' || searchResource.value !== 'wreck')
);
const activeSearchSort = computed({
  get: () =>
    searchResource.value === 'wreck' && searchSort.value === 'primary'
      ? 'nearest'
      : searchSort.value,
  set: (sort) => {
    searchSort.value = sort;
    localStorage.setItem(SEARCH_SORT_KEY, sort);
    void runResourceSearch();
  },
});

async function runResourceSearch() {
  const resource = searchResource.value;
  const sort = activeSearchSort.value;
  const origin = stationInfo.value;
  searchError.value = null;
  if (!resource || !origin) {
    clearResourceSearch();
    return;
  }
  try {
    const result = await apiClient.get<ResourceSearchResponse>('/world/resource-search', {
      params: { resource, x: origin.x, y: origin.y, sort },
    });
    if (searchResource.value !== resource || activeSearchSort.value !== sort) return;
    searchResult.value = result;
    const color = resource === 'wreck' ? '#c27cff' : resourceColor(resource);
    renderer?.setSearchHits(result.hits, Number.parseInt(color.slice(1), 16));
  } catch (error) {
    searchError.value = apiErrorMessage(error, 'Search failed');
  }
}

function clearResourceSearch() {
  searchResource.value = '';
  searchResult.value = null;
  renderer?.setSearchHits([], 0);
}

function openSearchHit(hit: { id: string; x: number; y: number }) {
  focusMap(hit.x, hit.y);
  selectAsteroid(hit.id);
}

const isSelectedAsteroid = (id: string) =>
  selectedEntity.value?.type === 'asteroid' && selectedEntity.value.id === id;

function selectAsteroid(id: string) {
  stationPanelOpen.value = false;
  selectedEntity.value = { type: 'asteroid', id };
}

function openAccountModal(
  kind: 'logbook' | 'ranking' | 'alliance' | 'achievements' | 'news' | 'feedback' | 'settings'
) {
  accountModal.value = kind;
  if (kind === 'logbook') logbook.markLogbookSeen();
}

const worldEl = useTemplateRef<HTMLDivElement>('worldRef');
/** Set once mounted; `world` is the instance to destroy, also while it still mounts. */
let renderer: WorldRenderer | null = null;

function focusFromRanking(at: { x: number; y: number }): void {
  accountModal.value = null;
  renderer?.focusOn(at.x, at.y);
}
/** From the alliance's attack list to the member's station, selected so Support is one click. */
function supportFromAlliance(at: { x: number; y: number }): void {
  accountModal.value = null;
  renderer?.focusStation(at.x, at.y);
}
let world: WorldRenderer | null = null;

let tripRefreshInterval: ReturnType<typeof setInterval> | null = null;
let chunkRefreshInterval: ReturnType<typeof setInterval> | null = null;
let alliedScannerInterval: ReturnType<typeof setInterval> | null = null;
// Registered at once so an unmount during the bootstrap below still removes them.
const unsubscribers = [
  // A settled trip can change the visible phase and the assignment, and it is the only event for
  // world changes from arrivals: depleted asteroids and debris, destroyed stations, new debris.
  wsClient.on('transport_tick_completed', () => {
    scheduleChunkRefresh();
    scheduleMiningRefresh();
  }),
  wsClient.on('mining_tick_completed', scheduleMiningRefresh),
  // Charted sectors, founded colonies and new limits change the sector layer.
  wsClient.on('world_mission_completed', () => {
    missionSettledAt = performance.now();
    void loadSectorMap();
    // The asteroids of a sector just charted.
    scheduleChunkRefresh();
  }),
  // The slot is free again, and the settler now flies home.
  wsClient.on('world_mission_recalled', () => {
    void loadSectorMap();
    scheduleMiningRefresh();
  }),
  wsClient.on('fleet_recalled', scheduleMiningRefresh),
  wsClient.on('research_completed', () => void loadSectorMap()),
  // One slot is free, another taken; distances and launch options start at the new place.
  wsClient.on('stations_changed', () => void loadSectorMap()),
  // Chunks or trips that failed to load while offline are never retried on their own.
  wsClient.onReconnected(() => {
    void loadSectorMap();
    scheduleChunkRefresh();
    scheduleMiningRefresh();
  }),
];

// A destroyed station drops out of the list; reload to pick another one or found a new one.
watch(
  () => stationStore.state.stations.map((station) => station.id).join(),
  () => {
    if (!stationId.value || stationStore.state.stations.some((s) => s.id === stationId.value)) {
      return;
    }
    localStorage.removeItem('active_station_id');
    window.location.reload();
  }
);

async function loadSectorMap() {
  const requested = stationId.value;
  if (!requested) return;
  const map = await apiClient
    .get<SectorMapResponse>('/world/sectors', { params: { stationId: requested } })
    .catch(() => null);
  // The player may have switched stations meanwhile.
  if (!map || isDisposed() || requested !== stationId.value) return;
  sectorMap.value = map;
  renderer?.setSectorMap(map);
}

onMounted(async () => {
  const loaded = await stationStore.stationsLoaded();
  if (isDisposed()) return;
  const preferredId = localStorage.getItem('active_station_id');
  const active =
    stationStore.state.stations.find((station) => station.id === preferredId) ??
    stationStore.state.stations[0];
  if (!active) {
    if (loaded) needsStation.value = true;
    else unreachable.value = true;
    return;
  }
  stationId.value = active.id;
  await nextTick();
  if (isDisposed() || !worldEl.value) return;

  world = new WorldRenderer();

  // Forward drag state → cursor class
  world.onDragStateChange = (dragging) => {
    isDragging.value = dragging;
    if (dragging) hoveringEntity.value = false;
  };

  // Hover state → cursor class
  world.onHoverEntityChange = (isHovering) => {
    hoveringEntity.value = isHovering;
  };

  // Asteroid clicked → select it and close the station panel
  world.onAsteroidClick = selectAsteroid;

  // Station clicked → open station panel
  world.onStationClick = () => {
    deselect();
    stationPanelOpen.value = true;
  };

  world.onForeignStationClick = (station) => {
    if (station.isOwn) {
      activateStation(station.id);
      showStationPanel(null);
      return;
    }
    stationPanelOpen.value = false;
    selectedEntity.value = { type: 'station', station };
  };

  world.onSlotClick = (slot) => {
    missionLaunch.value = { kind: 'colony', slot };
  };
  world.onFrontierClick = (target) => {
    missionLaunch.value = { kind: 'drone', target };
    // Another tab may have launched a drone since, which raises the price.
    void loadSectorMap();
  };

  // Empty space clicked → deselect all
  world.onEmptyClick = () => {
    deselect();
    stationPanelOpen.value = false;
  };

  world.onReplayChange = (state) => (replay.value = state);

  await world.mount(worldEl.value, toStationInfo(active), ownStations.value);
  if (isDisposed()) return;
  renderer = world;
  if (scannerBypass.value && canBypassScanner.value) {
    renderer.setScannerBypass(true);
  }
  renderer.setStationSelected(stationPanelOpen.value);
  renderer.setIncomingAttacks(incomingAttacks.value);
  drawAssignments();
  const target = targetFromQuery(window.location.search);
  const position = positionFromQuery(window.location.search);
  // Read once: a reload starts at the own station again.
  if (target || position) {
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }
  if (target) openTarget(target);
  if (position) focusMap(position.x, position.y);
  await loadSectorMap();
  if (isDisposed()) return;
  await loadTrips();
  if (isDisposed()) return;
  // Time-lapse flights last seconds; poll often enough to see them.
  tripRefreshInterval = setInterval(() => void loadTrips(), timeLapse ? 1_000 : 5_000);
  void loadAlliedScanners();
  // Members' stations and scanner upgrades send this player no event.
  alliedScannerInterval = setInterval(() => void loadAlliedScanners(), 30_000);
  // Other players' new stations and sectors send no event; let the time-lapse show the map grow.
  if (timeLapse) chunkRefreshInterval = setInterval(() => renderer?.refreshVisibleChunks(), 5_000);
});

// The station brackets follow the panel, however it was opened or closed.
watch(stationPanelOpen, (open) => renderer?.setStationSelected(open));

// Sync selected asteroid → corners on the map
watch(selectedEntity, (entity) => {
  if (!renderer) return;
  if (entity?.type === 'asteroid') {
    renderer.setSelectedAsteroid(entity.id);
  } else {
    renderer.setSelectedAsteroid(null);
  }
});

onUnmounted(() => {
  disposed = true;
  stopAnnouncements();
  stopFeedback();
  stopOverview();
  stopNotifications();
  stopAchievements();
  stopResearch();
  research.closeView();
  combatStore.watch(null);
  scheduleMiningRefresh.cancel();
  scheduleChunkRefresh.cancel();
  for (const unsubscribe of unsubscribers) unsubscribe();
  if (tripRefreshInterval) clearInterval(tripRefreshInterval);
  if (chunkRefreshInterval) clearInterval(chunkRefreshInterval);
  if (alliedScannerInterval) clearInterval(alliedScannerInterval);
  world?.destroy();
  world = renderer = null;
  deselect();
});

function cursorClass() {
  if (isDragging.value) return 'cursor-grabbing';
  if (hoveringEntity.value) return 'cursor-pointer';
  return 'cursor-grab';
}

function toggleScannerBypass() {
  scannerBypass.value = !scannerBypass.value;
  localStorage.setItem('dev_scanner_bypass', String(scannerBypass.value));
  renderer?.setScannerBypass(scannerBypass.value);
  void loadTrips();
}

const adminBusy = ref(false);
const adminError = ref<string | null>(null);

/** Admin: unlocks the wreck's sector if needed, drops the scanner and opens the wreck. */
async function goToWreck(wreck: AdminWreck) {
  if (!renderer) return;
  adminBusy.value = true;
  adminError.value = null;
  try {
    if (!wreck.discovered) {
      await apiClient.post('/admin/sectors', { sectorX: wreck.sectorX, sectorY: wreck.sectorY });
      wreck.discovered = true;
      await loadSectorMap();
    }
    if (!scannerBypass.value) toggleScannerBypass();
    renderer.focusOn(wreck.x, wreck.y);
    // The id is random per world; look the wreck up by its position in its chunk.
    const chunkX = Math.floor(wreck.x / CHUNK_SIZE);
    const chunkY = Math.floor(wreck.y / CHUNK_SIZE);
    const chunk = await apiClient.get<WorldChunkResponse>('/world/chunks', {
      params: {
        minChunkX: chunkX,
        maxChunkX: chunkX,
        minChunkY: chunkY,
        maxChunkY: chunkY,
        scannerBypass: true,
      },
    });
    const hit = chunk.asteroids.find((rock) => rock.x === wreck.x && rock.y === wreck.y);
    if (hit) selectAsteroid(hit.id);
    else adminError.value = 'Wreck not found in its chunk';
  } catch (error) {
    adminError.value = apiErrorMessage(error, 'Could not open the wreck');
  } finally {
    adminBusy.value = false;
  }
}

watch(canBypassScanner, (allowed) => {
  if (!allowed && scannerBypass.value) toggleScannerBypass();
});
</script>

<template>
  <div
    class="relative flex h-screen w-screen flex-col overflow-hidden bg-ui-bg text-left text-sm text-ui-text select-none"
  >
    <AnnouncementBanner @news="openAccountModal('news')" />
    <div v-if="unreachable" class="m-auto flex flex-col items-center gap-3" role="alert">
      <p class="ui-error">Server unreachable.</p>
      <button type="button" class="ui-btn h-8 px-3 text-xs" @click="reload">Retry</button>
    </div>

    <TopHud
      v-if="stationId"
      :station-id="stationId"
      @logbook="openAccountModal('logbook')"
      @ranking="openAccountModal('ranking')"
      @alliance="openAccountModal('alliance')"
      @achievements="openAccountModal('achievements')"
      @news="openAccountModal('news')"
      @feedback="openAccountModal('feedback')"
      @settings="openAccountModal('settings')"
      @open="(id) => openStation(id, 'overview')"
    />

    <div class="relative flex min-h-0 flex-1">
      <FoundStationForm v-if="needsStation" @feedback="openAccountModal('feedback')" />
      <!-- On phones the column covers the map, so it steps aside for a battle. -->
      <div class="contents" :class="{ 'max-sm:hidden': combatStore.state.watched }">
        <SituationPanel
          v-if="stationId"
          :active-station-id="stationId"
          @open="openStation"
          @logbook="openAccountModal('logbook')"
          @alliance="openAccountModal('alliance')"
          @frontier="showFrontier"
        >
          <ResourcePicker
            v-model="searchResource"
            class="min-w-0 flex-1"
            @update:model-value="runResourceSearch"
          />
        </SituationPanel>
      </div>

      <div class="relative min-w-0 flex-1" :class="cursorClass()">
        <!-- PixiJS canvas mount point -->
        <div ref="worldRef" class="absolute inset-0" />

        <div v-if="stationId" class="absolute left-3 top-3 z-10 flex flex-col items-start gap-2">
          <div class="flex gap-2">
            <ResourcePicker
              v-if="attentionPrefs.collapsed"
              v-model="searchResource"
              @update:model-value="runResourceSearch"
            />
            <AdminMenu
              v-if="canBypassScanner"
              :scanner-bypass="scannerBypass"
              :busy="adminBusy"
              :error="adminError"
              @toggle-scanner="toggleScannerBypass"
              @go="goToWreck"
            />
          </div>
          <p v-if="searchError" class="ui-error text-xs" role="alert">{{ searchError }}</p>
          <div
            v-if="searchResult && searchResource"
            class="flex max-h-[min(28rem,60vh)] w-80 cursor-default flex-col gap-1 rounded-md border border-ui-line bg-ui-panel/90 p-2 text-xs backdrop-blur-sm"
          >
            <div class="flex items-center justify-between gap-2 px-1">
              <span class="text-ui-soft">
                {{ searchResource === 'wreck' ? 'Wrecks' : resourceName(searchResource) }} ·
                {{ searchResult.hits.length }}{{ searchResult.truncated ? '+' : '' }}
              </span>
              <!-- Same look as the sort button in the Logistics tab. -->
              <label v-if="searchResult.hits.length > 1" class="relative ml-auto" @click.stop>
                <svg
                  class="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-ui-muted"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 3v10M2.5 10.5L5 13l2.5-2.5M11 13V3M8.5 5.5L11 3l2.5 2.5" />
                </svg>
                <select
                  v-model="activeSearchSort"
                  class="ui-input h-7 bg-transparent pl-7 text-xs font-semibold text-ui-muted transition hover:border-ui-muted hover:text-ui-text"
                  aria-label="Sort by"
                >
                  <option v-for="option in searchSorts" :key="option.key" :value="option.key">
                    {{ option.label }}
                  </option>
                </select>
              </label>
              <button
                type="button"
                class="ui-btn h-7 px-2"
                aria-label="Clear resource search"
                @click.stop="clearResourceSearch"
              >
                ×
              </button>
            </div>
            <p v-if="searchResult.hits.length === 0" class="px-1 text-ui-muted">
              Nothing in scanner range.
            </p>
            <!-- Keyed, so a new order starts at the top of the list. -->
            <ul :key="activeSearchSort" class="flex min-h-0 flex-col gap-1 overflow-y-auto">
              <li v-for="hit in searchResult.hits" :key="hit.id">
                <button
                  type="button"
                  class="ui-btn h-7 w-full justify-between gap-2 px-2 text-left"
                  :class="{ 'ui-tab-active': isSelectedAsteroid(hit.id) }"
                  :aria-pressed="isSelectedAsteroid(hit.id)"
                  @click.stop="openSearchHit(hit)"
                >
                  <span class="truncate"
                    >{{ asteroidName(hit)
                    }}<span
                      v-if="hit.primary && searchResource !== 'wreck'"
                      class="ml-2 text-xs font-normal text-ui-muted"
                      >Primary</span
                    ></span
                  >
                  <span class="shrink-0 whitespace-nowrap text-xs tabular-nums text-ui-muted"
                    >{{ distanceTo(hit) }} u · {{ hit.remainingAmount.toLocaleString() }}</span
                  >
                </button>
              </li>
            </ul>
          </div>
        </div>

        <BattleReplayBar
          v-if="combatStore.state.watched && replay"
          :key="combatStore.state.watched.id"
          :report="combatStore.state.watched"
          :replay="replay"
          @speed="setReplaySpeed"
          @skip="skipReplay"
          @restart="restartReplay"
          @close="combatStore.watch(null)"
        />
        <div
          v-else-if="stationId"
          class="pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-4 rounded-md border border-ui-line bg-ui-panel/80 px-3 py-1.5 text-xs text-ui-muted backdrop-blur-sm"
        >
          <span class="flex items-center gap-1.5"
            ><i class="h-2 w-2 rounded-full bg-ui-blue" />Outbound</span
          >
          <span class="flex items-center gap-1.5"
            ><i class="h-2 w-2 animate-pulse rounded-full bg-ui-amber" />Mining</span
          >
          <span class="flex items-center gap-1.5"
            ><i class="h-2 w-2 rounded-full bg-ui-orange" />Returning</span
          >
        </div>

        <!-- Detail panels float over the map so opening one never moves it. -->
        <!-- One frame for all of them: it slides on open and close, switching swaps in place. -->
        <Transition name="ui-panel">
          <div
            v-if="detailOpen"
            class="absolute inset-y-0 right-0 z-20 flex cursor-default shadow-2xl shadow-black/60"
          >
            <StationPanel
              v-if="stationPanelOpen && stationId"
              :key="stationId"
              v-model:section="stationSection"
              :station-id="stationId"
              @close="stationPanelOpen = false"
            />
            <TargetStationPanel
              v-else-if="selectedEntity?.type === 'station'"
              :station="selectedEntity.station"
              :origin="stationInfo"
              :allied="
                !selectedEntity.station.isOwn &&
                myAllianceTag !== null &&
                selectedEntity.station.allianceTag === myAllianceTag
              "
              :relation="targetRelation"
              @close="deselect()"
              @launched="onMiningChanged"
            >
              <template #diplomacy>
                <StationDiplomacy
                  :key="selectedEntity.station.id"
                  :station="selectedEntity.station"
                />
              </template>
            </TargetStationPanel>
            <AsteroidPanel
              v-else-if="selectedEntity?.type === 'asteroid'"
              :asteroid-id="selectedEntity.id"
              :station-id="stationId"
              :scanner-bypass="scannerBypass"
              @close="closeAsteroidPanel"
              @refresh="onMiningChanged"
            />
          </div>
        </Transition>
      </div>
    </div>

    <MissionLaunchModal
      v-if="missionLaunch && sectorMap && stationId"
      :station-id="stationId"
      :map="sectorMap"
      :launch="missionLaunch"
      @close="missionLaunch = null"
      @launched="onMissionLaunched"
    />
    <LogbookWindow
      v-if="accountModal === 'logbook' && stationId"
      :station-id="stationId"
      @close="accountModal = null"
    />
    <RankingWindow
      v-if="accountModal === 'ranking'"
      @close="accountModal = null"
      @focus="focusFromRanking"
    />
    <AchievementsWindow v-if="accountModal === 'achievements'" @close="accountModal = null" />
    <CelebrationHost @overview="openAccountModal('achievements')" />
    <NewsWindow v-if="accountModal === 'news'" @close="accountModal = null" />
    <FeedbackWindow v-if="accountModal === 'feedback'" @close="accountModal = null" />
    <SettingsWindow v-if="accountModal === 'settings'" @close="accountModal = null" />
    <UiModal
      v-if="accountModal === 'battle'"
      title="Combat report"
      size="lg"
      @close="accountModal = null"
    >
      <CombatReportDetail :combat-id="battleId" />
    </UiModal>
    <MessagesWindow v-if="messages.state.viewOpen" />
    <UiModal
      v-if="accountModal === 'alliance'"
      title="Alliance"
      :size="allianceStore.state.mine?.alliance ? 'xl' : 'lg'"
      flush
      :dirty="allianceDirty"
      @close="accountModal = null"
    >
      <AllianceTab
        v-model:dirty="allianceDirty"
        @support="supportFromAlliance"
        @focus="focusFromRanking"
      />
    </UiModal>
    <UiModal
      v-if="research.state.viewOpen && stationId"
      title="Research"
      size="xl"
      steady
      flush
      @close="research.closeView()"
    >
      <div class="relative flex h-full @max-[860px]/window:flex-col">
        <ResearchTree v-model:selected="researchSelected" class="min-w-0 flex-1" />
        <!-- Side panel; in a narrow window a strip below, a bottom sheet once a node is picked. -->
        <ResearchDetail
          :node-id="researchSelected"
          :station-id="stationId"
          :stations="stationStore.state.stations"
          :details="stationStore.state.details"
          class="w-[360px] shrink-0 border-l @max-[1000px]/window:w-[320px] @max-[860px]/window:w-full @max-[860px]/window:border-l-0"
          :class="{
            '@max-[860px]/window:absolute @max-[860px]/window:inset-x-0 @max-[860px]/window:bottom-0 @max-[860px]/window:max-h-[65%] @max-[860px]/window:rounded-t-xl @max-[860px]/window:border-t':
              researchSelected,
          }"
          @ship="openShipFromResearch"
          @defense="openFromResearch('defense')"
          @building="openBuildingFromResearch"
          @close="researchSelected = null"
        />
      </div>
    </UiModal>
  </div>
</template>
