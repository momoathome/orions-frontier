<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { AwayReport } from '@orions-frontier/shared';
import { useAuthStore } from '../auth/index.js';
import { CombatReportDetail, useCombatStore } from '../combat/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore, type StationSection } from '../station/index.js';
import { battles, costsOf, finishedRows, stalledRows, type ReportRow } from './away-report.js';
import { apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { formatClock, formatDuration } from '../../shared/lib/format.js';
import { guarded, live } from '../../shared/lib/live.js';
import AwayWork from './AwayWork.vue';
import CostList from '../../shared/ui/CostList.vue';
import UiModal from '../../shared/ui/UiModal.vue';

const emit = defineEmits<{
  open: [stationId: string, section: StationSection | null];
  logbook: [];
}>();

const MAX_BATTLES = 5;
const auth = useAuthStore();
const combat = useCombatStore();
const research = useResearchStore();
const stationStore = useStationStore();
const report = ref<AwayReport | null>(null);
const combatId = ref<string | null>(null);

// The repair button of a report opens the station, which this window would cover.
watch(
  () => stationStore.state.openRequest,
  (request) => {
    if (request) report.value = null;
  }
);

// Once per absence and account in this browser; the server keeps the absence until the next one.
const seenKey = () => `away_report_seen:${auth.user?.id ?? ''}`;
const load = () =>
  guarded(async () => {
    const latest = await apiClient.get<AwayReport | null>('/me/away-report');
    if (latest && localStorage.getItem(seenKey()) !== latest.until) report.value = latest;
  });
void load();
// A computer that slept comes back with the tab still open.
onUnmounted(wsClient.onReconnected(() => void load()));
// A tab in the background counts as away, so coming back to it ends an absence.
const onVisible = () => {
  if (!document.hidden) void load();
};
document.addEventListener('visibilitychange', onVisible);
onUnmounted(() => {
  document.removeEventListener('visibilitychange', onVisible);
});

function close() {
  if (report.value) localStorage.setItem(seenKey(), report.value.until);
  report.value = null;
  combatId.value = null;
}
// The replay runs on the map behind this window.
watch(
  () => combat.state.watched,
  (watched) => {
    if (watched) close();
  }
);

const entries = computed(() => report.value?.entries ?? []);
const fights = computed(() => battles(entries.value));
const delivered = computed(() => costsOf(report.value?.delivered ?? {}));
const looted = computed(() => costsOf(report.value?.looted ?? {}));
const lost = computed(() => report.value?.lost ?? []);
const period = computed(() => {
  if (!report.value) return '';
  const since = Date.parse(report.value.since);
  const hours = (Date.parse(report.value.until) - since) / 3_600_000;
  return `Away for ${formatDuration(hours)}, since ${formatClock(since, live.now)}`;
});

const owned = (id: string | null) => stationStore.state.stations.some((s) => s.id === id);
const multiStation = computed(() => stationStore.state.stations.length > 1);
/** The station's name where it says something: with several stations, or for a lost one. */
const at = (id: string | null) =>
  !id ? '' : !owned(id) ? 'Lost station' : multiStation.value ? stationStore.stationName(id) : '';

const listed = (rows: ReportRow[]) =>
  rows.map((row) => ({
    ...row,
    place: at(row.stationId),
    canOpen: row.section === null || owned(row.stationId),
  }));
const stalled = computed(() => listed(stalledRows(entries.value)));
const finished = computed(() => listed(finishedRows(entries.value)));
const hasResources = computed(
  () => delivered.value.length + looted.value.length + lost.value.length > 0
);
/** What happened to the player on the left, what the stations achieved on the right. */
const twoParts = computed(
  () =>
    fights.value.length + stalled.value.length > 0 &&
    (hasResources.value || finished.value.length > 0)
);
function go(stationId: string | null, section: StationSection | null) {
  close();
  if (stationId) emit('open', stationId, section);
  else research.openView();
}
function openLogbook() {
  close();
  emit('logbook');
}
</script>

<template>
  <UiModal
    v-if="report"
    :title="combatId ? 'Combat report' : 'While you were away'"
    :size="combatId || twoParts ? 'lg' : 'md'"
    :back="combatId ? 'Summary' : null"
    @back="combatId = null"
    @close="close"
  >
    <template v-if="!combatId" #subtitle>
      <p class="text-[13px] text-ui-muted">{{ period }}</p>
    </template>

    <CombatReportDetail v-if="combatId" :combat-id="combatId" />

    <div v-else class="away" :class="{ two: twoParts }">
      <div v-if="fights.length + stalled.length > 0" class="flex min-w-0 flex-col gap-5">
        <section v-if="fights.length > 0" class="flex flex-col gap-2" aria-label="Battles">
          <h3 class="ui-label">Battles</h3>
          <ul class="flex flex-col gap-2">
            <li
              v-for="fight in fights.slice(0, MAX_BATTLES)"
              :key="fight.id"
              class="flex items-center gap-3 rounded-lg border px-3 py-2"
              :class="
                fight.type === 'combat_defended'
                  ? 'border-[#4a2226] bg-[#1c0f13]'
                  : 'border-ui-line bg-ui-card'
              "
            >
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="text-[13px] text-ui-text">{{ fight.summary }}</span>
                <span class="text-xs text-ui-muted">
                  {{ formatClock(Date.parse(fight.occurredAt), live.now) }}
                  <template v-if="at(fight.stationId)">· {{ at(fight.stationId) }}</template>
                </span>
              </span>
              <button
                v-if="fight.combatId"
                type="button"
                class="ui-btn h-8 px-3 text-xs"
                @click="combatId = fight.combatId"
              >
                Report
              </button>
            </li>
          </ul>
          <p v-if="fights.length > MAX_BATTLES" class="text-xs text-ui-muted">
            +{{ fights.length - MAX_BATTLES }} more in the logbook
          </p>
        </section>
        <AwayWork title="Needs you" :rows="stalled" @open="go($event.stationId, $event.section)" />
      </div>
      <div v-if="hasResources || finished.length > 0" class="flex min-w-0 flex-col gap-5">
        <section v-if="hasResources" class="flex flex-col gap-2" aria-label="Resources">
          <h3 class="ui-label">Resources</h3>
          <div v-if="delivered.length > 0" class="flex gap-3 px-3">
            <span class="w-24 shrink-0 text-[13px] text-ui-muted">Delivered</span>
            <CostList :costs="delivered" aria-label="Delivered" />
          </div>
          <div v-if="looted.length > 0" class="flex gap-3 px-3">
            <span class="w-24 shrink-0 text-[13px] text-ui-muted">Looted</span>
            <CostList :costs="looted" aria-label="Looted" />
          </div>
          <div
            v-for="entry in lost"
            :key="entry.stationId"
            class="flex items-center gap-3 rounded-lg border border-[#3a2e14] bg-[#141109] px-3 py-2"
          >
            <span class="flex min-w-0 flex-1 flex-col gap-1">
              <span class="text-[13px] text-ui-amber">
                Lost to full storage
                <template v-if="at(entry.stationId)">· {{ at(entry.stationId) }}</template>
              </span>
              <CostList :costs="costsOf(entry.resources)" aria-label="Lost" />
            </span>
            <button
              v-if="owned(entry.stationId)"
              type="button"
              class="ui-btn h-8 px-3 text-xs"
              @click="go(entry.stationId, 'buildings')"
            >
              Warehouse
            </button>
          </div>
        </section>
        <AwayWork title="Finished" :rows="finished" @open="go($event.stationId, $event.section)" />
      </div>
    </div>

    <template #footer>
      <button type="button" class="ui-btn" @click="openLogbook">Open logbook</button>
      <button type="button" class="ui-btn ui-btn-primary" @click="close">Continue</button>
    </template>
  </UiModal>
</template>

<style scoped>
.away {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px 32px;
}
@container window (min-width: 860px) {
  .two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
