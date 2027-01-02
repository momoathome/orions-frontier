import { computed, reactive, watch } from 'vue';
import type { UserTrip } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { debounced } from '../../shared/lib/debounce.js';
import { gameNow, guarded, live } from '../../shared/lib/live.js';
import { gameTitle, pageTitle } from '../../shared/lib/page-title.js';
import { resourceName } from '../../shared/lib/resources.js';
import { useAllianceStore } from '../alliance/index.js';
import { useCombatStore } from '../combat/index.js';
import { useLogbookStore } from '../logbook/index.js';
import { useMessagesStore } from '../messages/index.js';
import { useRankingStore } from '../ranking/index.js';
import { useStationStore, type StationSection } from '../station/index.js';

export type AlertTone = 'danger' | 'warning' | 'info';
export interface Alert {
  key: string;
  tone: AlertTone;
  title: string;
  detail: string;
  stationId: string;
  section: StationSection;
}

const STORAGE_WARNING = 0.9;

const state = reactive<{ trips: UserTrip[] }>({ trips: [] });
const station = useStationStore();
const combat = useCombatStore();
const logbook = useLogbookStore();
const messages = useMessagesStore();
const alliance = useAllianceStore();
const ranking = useRankingStore();

let tripsRequest = 0;
const refreshTrips = () =>
  guarded(async () => {
    const request = ++tripsRequest;
    const trips = await apiClient.get<UserTrip[]>('/me/trips');
    if (request === tripsRequest) state.trips = trips;
  });

async function refreshAll(): Promise<void> {
  await station.refreshStations();
  await refreshRest();
}

async function refreshRest(): Promise<void> {
  await Promise.all([
    ...station.state.stations.map((s) => station.refreshStation(s.id)),
    station.refreshSalvage(),
    refreshTrips(),
    combat.refreshCombats(),
    logbook.refreshLogbook(),
    ranking.refreshRanking(),
    messages.refreshConversations(),
  ]);
}

// Ticks settle many trips at once; reload once per burst.
const scheduleAll = debounced(refreshAll, 1_000);
const scheduleProgress = debounced(
  () => Promise.all([logbook.refreshLogbook(), ranking.refreshRanking()]),
  500
);

// The player waited for these, so the Influence in the header rises at once. Ships finish too often
// for that: every load scans all stations.
const scheduleInfluence = debounced(() => ranking.refreshRanking(true), 500);

/** Soonest attack on any own station. */
const nextAttackAt = computed(() => {
  const own = new Set(station.state.stations.map((s) => s.id));
  const arrivals = combat.state.combats
    .filter((report) => report.status === 'traveling' && own.has(report.defenderStationId))
    .map((report) => Date.parse(report.arrivesAt));
  return arrivals.length > 0 ? Math.min(...arrivals) : null;
});

/** Loads the account overview (stations, trips, combats, logbook, ranking, messages) and keeps it current. */
function start(): () => void {
  const stopStations = station.start();
  void station.stationsLoaded().then(refreshRest);
  const clock = window.setInterval(() => (live.now = gameNow()), 1_000);
  const unsubscribers = [
    watch(
      () => gameTitle(nextAttackAt.value, live.now),
      (title) => (document.title = title)
    ),
    // Salvagers just loaded, built or back home.
    watch(station.hasDockedSalvagers, (docked) => docked && void station.refreshSalvage()),
    // A scanner upgrade can reveal a wreck.
    wsClient.on('building_upgrade_completed', () => void station.refreshSalvage()),
    wsClient.on('mining_tick_completed', scheduleAll),
    wsClient.on('transport_tick_completed', scheduleAll),
    wsClient.on('building_upgrade_completed', scheduleProgress),
    wsClient.on('building_upgrade_completed', scheduleInfluence),
    wsClient.on('defense_upgrade_completed', scheduleProgress),
    wsClient.on('defense_upgrade_completed', scheduleInfluence),
    wsClient.on('spacecraft_build_completed', scheduleProgress),
    wsClient.on('world_mission_completed', scheduleAll),
    wsClient.on('world_mission_recalled', scheduleAll),
    wsClient.on('fleet_recalled', scheduleAll),
    wsClient.on('stations_changed', scheduleAll),
    // Research changes station modifiers, and Parallel Construction starts queued upgrades.
    wsClient.on('research_completed', scheduleAll),
    wsClient.on('research_completed', scheduleInfluence),
    wsClient.on('incoming_attack', () => void combat.refreshCombats()),
    wsClient.on('message_received', messages.onMessageReceived),
    wsClient.on('alliance_requests_changed', () => void alliance.refreshAlliance()),
    wsClient.on('alliance_changed', () => void alliance.refreshAlliance()),
    // The logbook tells what the operator did.
    wsClient.on('alliance_changed', scheduleAll),
    // Events sent while the socket was down are lost; reload everything once.
    wsClient.onReconnected(() => {
      void refreshAll();
      void alliance.refreshAlliance();
    }),
  ];
  return () => {
    stopStations();
    window.clearInterval(clock);
    scheduleAll.cancel();
    scheduleProgress.cancel();
    scheduleInfluence.cancel();
    for (const unsubscribe of unsubscribers) unsubscribe();
    document.title = pageTitle();
  };
}

const alerts = computed<Alert[]>(() => {
  const list: Alert[] = [];
  for (const report of combat.state.combats) {
    const target = station.state.stations.find((s) => s.id === report.defenderStationId);
    if (!target || report.status !== 'traveling') continue;
    list.push({
      key: `attack:${report.id}`,
      tone: 'danger',
      title: 'Incoming attack',
      detail: target.name,
      stationId: target.id,
      section: 'defense',
    });
  }
  for (const own of station.state.stations) {
    const { idleMiners, idleSalvagers } = station.stationFleet(own.id);
    if (idleMiners > 0) {
      list.push({
        key: `idle:${own.id}`,
        tone: 'warning',
        title: `${idleMiners} ${idleMiners === 1 ? 'miner' : 'miners'} idle`,
        detail: `${own.name}: assign them to an asteroid`,
        stationId: own.id,
        section: 'logistics',
      });
    }
    if (idleSalvagers > 0) {
      list.push({
        key: `salvage:${own.id}`,
        tone: 'warning',
        title: `${idleSalvagers} ${idleSalvagers === 1 ? 'salvager' : 'salvagers'} idle`,
        detail: `${own.name}: assign them to a wreck or debris field`,
        stationId: own.id,
        section: 'logistics',
      });
    }
    const storage = station.stationStorage(own.id);
    if (storage.resourceKey && storage.fill >= STORAGE_WARNING) {
      list.push({
        key: `storage:${own.id}`,
        tone: 'warning',
        title: `${resourceName(storage.resourceKey)} storage ${Math.round(storage.fill * 100)}%`,
        detail: `${own.name}: upgrade the Warehouse`,
        stationId: own.id,
        section: 'buildings',
      });
    }
    const affordable = station.affordableUpgrades(own.id);
    if (affordable.length > 0) {
      list.push({
        key: `upgrade:${own.id}`,
        tone: 'info',
        title:
          affordable.length === 1
            ? `${affordable[0]?.definition.name} upgrade affordable`
            : `${affordable.length} upgrades affordable`,
        detail: own.name,
        stationId: own.id,
        section: 'buildings',
      });
    }
  }
  return list;
});

const overviewStore = reactive({ state, alerts, start, refreshTrips });

export const useOverviewStore = () => overviewStore;
