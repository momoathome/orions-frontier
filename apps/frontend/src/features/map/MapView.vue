<script setup lang="ts">
import { computed, nextTick, ref, watch, onMounted, onUnmounted, useTemplateRef } from 'vue';
import { useAuthStore } from '../auth/index.js';
import { TargetStationPanel, useCombatStore } from '../combat/index.js';
import { LogbookTab, useLogbookStore } from '../logbook/index.js';
import { AsteroidPanel } from '../mining/index.js';
import { MissionLaunchModal, type MissionLaunch } from '../missions/index.js';
import { SituationPanel, StationPanel, TopHud, useOverviewStore } from '../overview/index.js';
import { RankingTab } from '../ranking/index.js';
import { AllianceTab, useAllianceStore } from '../alliance/index.js';
import { ResearchDetail, ResearchTree, useResearchStore } from '../research/index.js';
import {
  FoundStationForm,
  stationSections,
  useStationStore,
  type StationSection,
} from '../station/index.js';
import UiModal from '../../shared/ui/UiModal.vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { wsClient } from '../../shared/api/ws-client';
import { debounced } from '../../shared/lib/debounce';
import { live, timeLapse } from '../../shared/lib/live.js';
import AdminMenu from './AdminMenu.vue';
import { CHUNK_SIZE } from './world/constants.js';
import {
  asteroidName,
  resourceKeys,
  type AdminWreck,
  type ResourceKey,
  type ResourceSearchResponse,
  type ScannerCircle,
  type WorldChunkResponse,
} from '@orions-frontier/shared';
import { resourceColor, resourceName } from '../../shared/lib/resources';
import { WorldRenderer } from './world/WorldRenderer.js';
import type { StationInfo, AssignedAsteroid, IncomingAttack } from './world/WorldRenderer.js';
import type { AsteroidHit } from './world/AsteroidLayer.js';
import type { ActiveMovement } from './world/TripLayer.js';
import type {
  SectorMapResponse,
  Station,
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
const stationSection = ref<StationSection>('buildings');
const accountModal = ref<'logbook' | 'ranking' | 'alliance' | null>(null);
const overview = useOverviewStore();
const stopOverview = overview.start();
const stationStore = useStationStore();
const logbook = useLogbookStore();
// The research view is account-wide; chips in any panel open it through the store.
const research = useResearchStore();
const stopResearch = research.start();
const researchSelected = ref<string | null>(null);
const OPEN_SECTION_KEY = 'open_station_section';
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
const myAllianceTag = computed(() => allianceStore.state.mine?.alliance?.tag ?? null);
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

let tripsRequest = 0;
async function loadTrips(): Promise<void> {
  if (!renderer) return;
  const request = ++tripsRequest;
  try {
    const range = renderer.getVisibleChunkRange();
    const response = await apiClient.get<VisibleWorldMovement[]>('/world/trips', {
      params: {
        minChunkX: range.minChunkX,
        maxChunkX: range.maxChunkX,
        minChunkY: range.minChunkY,
        maxChunkY: range.maxChunkY,
        scannerBypass: scannerBypass.value,
      },
    });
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
  () => ownStations.value.map((s) => `${s.id}:${s.x}:${s.y}:${s.scannerRange}`).join(),
  () => {
    if (!renderer) return;
    renderer.setScannerStations(ownStations.value);
    renderer.refreshVisibleChunks();
    void loadTrips();
  }
);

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
  void loadSectorMap();
  void loadTrips();
}

/** Opens a station's panel; another own station becomes active first (reload, as on the map). */
function openStation(id: string, section: StationSection | null) {
  if (id !== stationId.value) {
    localStorage.setItem('active_station_id', id);
    if (section) localStorage.setItem(OPEN_SECTION_KEY, section);
    window.location.reload();
    return;
  }
  deselect();
  if (section) stationSection.value = section;
  stationPanelOpen.value = true;
}

const focusMap = (x: number, y: number) => renderer?.focusOn(x, y);

function openFromResearch(section: StationSection) {
  research.closeView();
  if (stationId.value) openStation(stationId.value, section);
}

const NEAREST_ASTEROIDS = 10;
const asteroidList = ref<AsteroidHit[] | null>(null);
const distanceTo = (asteroid: { x: number; y: number }) =>
  stationInfo.value
    ? Math.round(Math.hypot(asteroid.x - stationInfo.value.x, asteroid.y - stationInfo.value.y))
    : 0;

/** Lists the nearest loaded asteroids as buttons, so mining works without the canvas. */
function toggleAsteroidList() {
  const origin = stationInfo.value;
  asteroidList.value =
    asteroidList.value || !renderer || !origin
      ? null
      : renderer.nearestAsteroids(origin.x, origin.y, NEAREST_ASTEROIDS);
}

// Resource search: hits inside scanner coverage, ringed on the map and listed nearest first.
// known-limit: a snapshot; it refreshes when picked again, not as hits are mined out.
const searchResource = ref<ResourceKey | ''>('');
const searchResult = ref<ResourceSearchResponse | null>(null);
const searchError = ref<string | null>(null);

async function runResourceSearch() {
  const resource = searchResource.value;
  const origin = stationInfo.value;
  searchError.value = null;
  if (!resource || !origin) {
    clearResourceSearch();
    return;
  }
  asteroidList.value = null;
  try {
    const result = await apiClient.get<ResourceSearchResponse>('/world/resource-search', {
      params: { resource, x: origin.x, y: origin.y },
    });
    if (searchResource.value !== resource) return;
    searchResult.value = result;
    renderer?.setSearchHits(result.hits, Number.parseInt(resourceColor(resource).slice(1), 16));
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

function selectAsteroid(id: string) {
  asteroidList.value = null;
  stationPanelOpen.value = false;
  selectedEntity.value = { type: 'asteroid', id };
}

function openAccountModal(kind: 'logbook' | 'ranking' | 'alliance') {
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
  wsClient.on('world_mission_completed', () => void loadSectorMap()),
  wsClient.on('research_completed', () => void loadSectorMap()),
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
  if (!stationId.value) return;
  const map = await apiClient
    .get<SectorMapResponse>('/world/sectors', { params: { stationId: stationId.value } })
    .catch(() => null);
  if (!map || isDisposed()) return;
  sectorMap.value = map;
  renderer?.setSectorMap(map);
}

onMounted(async () => {
  await stationStore.stationsLoaded();
  if (isDisposed()) return;
  const preferredId = localStorage.getItem('active_station_id');
  const active =
    stationStore.state.stations.find((station) => station.id === preferredId) ??
    stationStore.state.stations[0];
  if (!active) {
    if (live.online) needsStation.value = true;
    else unreachable.value = true;
    return;
  }
  stationId.value = active.id;
  const pendingSection = localStorage.getItem(OPEN_SECTION_KEY);
  localStorage.removeItem(OPEN_SECTION_KEY);
  const restoredSection = stationSections.find((entry) => entry === pendingSection);
  if (restoredSection) {
    stationSection.value = restoredSection;
    stationPanelOpen.value = true;
  }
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
      openStation(station.id, null);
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
  };

  // Empty space clicked → deselect all
  world.onEmptyClick = () => {
    deselect();
    stationPanelOpen.value = false;
  };

  await world.mount(worldEl.value, toStationInfo(active), ownStations.value);
  if (isDisposed()) return;
  renderer = world;
  if (scannerBypass.value && canBypassScanner.value) {
    renderer.setScannerBypass(true);
  }
  renderer.setStationSelected(stationPanelOpen.value);
  renderer.setIncomingAttacks(incomingAttacks.value);
  drawAssignments();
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

// Sync selected asteroid → renderer selection ring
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
  stopOverview();
  stopResearch();
  research.closeView();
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
    <FoundStationForm v-if="needsStation" />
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
    />

    <div class="flex min-h-0 flex-1">
      <SituationPanel
        v-if="stationId"
        :active-station-id="stationId"
        @open="openStation"
        @focus="focusMap"
        @logbook="openAccountModal('logbook')"
      />

      <div class="relative min-w-0 flex-1" :class="cursorClass()">
        <!-- PixiJS canvas mount point -->
        <div ref="worldRef" class="absolute inset-0" />

        <div v-if="stationId" class="absolute left-3 top-3 z-10 flex flex-col items-start gap-2">
          <div class="flex gap-2">
            <button
              type="button"
              class="ui-btn h-8 bg-ui-panel/80 px-3 text-xs"
              :aria-expanded="asteroidList !== null"
              @click.stop="toggleAsteroidList"
            >
              Nearby asteroids
            </button>
            <select
              v-model="searchResource"
              class="ui-input h-8 w-auto bg-ui-panel/80 text-xs"
              aria-label="Find a resource in scanner range"
              @click.stop
              @change="runResourceSearch"
            >
              <option value="">Find resource…</option>
              <option v-for="key in resourceKeys" :key="key" :value="key">
                {{ resourceName(key) }}
              </option>
            </select>
            <AdminMenu
              v-if="canBypassScanner"
              :scanner-bypass="scannerBypass"
              :busy="adminBusy"
              :error="adminError"
              @toggle-scanner="toggleScannerBypass"
              @go="goToWreck"
            />
          </div>
          <ul
            v-if="asteroidList"
            class="flex cursor-default flex-col gap-1 rounded-md border border-ui-line bg-ui-panel/90 p-2 text-xs backdrop-blur-sm"
          >
            <li v-if="asteroidList.length === 0" class="px-2 text-ui-muted">None loaded</li>
            <li v-for="asteroid in asteroidList" :key="asteroid.id">
              <button
                type="button"
                class="ui-btn h-7 w-full px-2 text-left"
                @click.stop="selectAsteroid(asteroid.id)"
              >
                Asteroid · {{ distanceTo(asteroid) }} u
              </button>
            </li>
          </ul>
          <p v-if="searchError" class="ui-error text-xs" role="alert">{{ searchError }}</p>
          <div
            v-if="searchResult && searchResource"
            class="flex max-h-80 w-64 cursor-default flex-col gap-1 rounded-md border border-ui-line bg-ui-panel/90 p-2 text-xs backdrop-blur-sm"
          >
            <div class="flex items-center justify-between gap-2 px-1">
              <span class="text-ui-soft">
                {{ resourceName(searchResource) }} · {{ searchResult.hits.length
                }}{{ searchResult.truncated ? '+' : '' }} in scanner range
              </span>
              <button
                type="button"
                class="ui-btn h-6 px-2"
                aria-label="Clear resource search"
                @click.stop="clearResourceSearch"
              >
                ×
              </button>
            </div>
            <p v-if="searchResult.hits.length === 0" class="px-1 text-ui-muted">
              Nothing in scanner range.
            </p>
            <ul class="flex min-h-0 flex-col gap-1 overflow-y-auto">
              <li v-for="hit in searchResult.hits" :key="hit.id">
                <button
                  type="button"
                  class="ui-btn h-7 w-full justify-between gap-2 px-2 text-left"
                  @click.stop="openSearchHit(hit)"
                >
                  <span class="truncate">{{ asteroidName(hit) }}</span>
                  <span class="tabular-nums text-ui-muted"
                    >{{ distanceTo(hit) }} u · {{ hit.remainingAmount.toLocaleString() }}</span
                  >
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div
          v-if="stationId"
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
        <div class="absolute inset-y-0 right-0 z-20 flex cursor-default shadow-2xl shadow-black/60">
          <StationPanel
            v-if="stationPanelOpen && stationId"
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
            @close="deselect()"
            @launched="onMiningChanged"
          />
          <AsteroidPanel
            v-else-if="selectedEntity?.type === 'asteroid'"
            :asteroid-id="selectedEntity.id"
            :station-id="stationId"
            :scanner-bypass="scannerBypass"
            @close="closeAsteroidPanel"
            @refresh="onMiningChanged"
          />
        </div>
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
    <UiModal
      v-if="accountModal === 'logbook' && stationId"
      title="Logbook"
      wide
      @close="accountModal = null"
    >
      <LogbookTab :station-id="stationId" />
    </UiModal>
    <UiModal v-if="accountModal === 'ranking'" title="Ranking" wide @close="accountModal = null">
      <RankingTab @focus="focusFromRanking" />
    </UiModal>
    <UiModal v-if="accountModal === 'alliance'" title="Alliance" full @close="accountModal = null">
      <AllianceTab @support="supportFromAlliance" @focus="focusFromRanking" />
    </UiModal>
    <UiModal
      v-if="research.state.viewOpen && stationId"
      title="Research"
      full
      @close="research.closeView()"
    >
      <div class="relative flex h-full">
        <ResearchTree v-model:selected="researchSelected" class="min-w-0 flex-1" />
        <!-- Side panel on desktop, bottom sheet on phones once a node is picked. -->
        <ResearchDetail
          :node-id="researchSelected"
          :station-id="stationId"
          :stations="stationStore.state.stations"
          :details="stationStore.state.details"
          class="w-[360px] shrink-0 border-l max-sm:absolute max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[65%] max-sm:w-full max-sm:rounded-t-xl max-sm:border-l-0 max-sm:border-t"
          :class="{ 'max-sm:hidden': !researchSelected }"
          @build="openFromResearch"
          @close="researchSelected = null"
        />
      </div>
    </UiModal>
  </div>
</template>
