<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import type { FrontierResponse, WorldMission } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { wsClient } from '../../shared/api/ws-client';
import { loadOlder, mergeById } from '../../shared/lib/paging';
import LoadMoreButton from '../../shared/ui/LoadMoreButton.vue';
import { useResearchStore } from '../research/index.js';

const { stationId } = defineProps<{ stationId: string }>();
const MISSION_PAGE = 10;
const research = useResearchStore();
const frontier = ref<FrontierResponse | null>(null);
const missions = ref<WorldMission[]>([]);
const allMissionsLoaded = ref(false);
const error = ref<string | null>(null);

// The server enforces both limits; these only explain a disabled button.
const exploreBlocker = computed(() => {
  const expeditions = frontier.value?.expeditions;
  if (!expeditions) return null;
  if (!expeditions.canExplore) return 'research';
  return expeditions.active >= expeditions.limit
    ? `Expedition limit reached (${expeditions.active}/${expeditions.limit})`
    : null;
});
const colonyLimitReached = computed(() => {
  const colonization = frontier.value?.colonization;
  return colonization ? colonization.stations >= colonization.limit : false;
});

async function load() {
  const [frontierResponse, missionResponse] = await Promise.all([
    apiClient.get<FrontierResponse>('/world/frontier', {
      params: { stationId },
    }),
    apiClient.get<WorldMission[]>('/me/world-missions', { params: { limit: MISSION_PAGE } }),
  ]);
  frontier.value = frontierResponse;
  missions.value = mergeById(missionResponse, missions.value);
}

async function loadOlderMissions() {
  const { list, done } = await loadOlder('/me/world-missions', missions.value, MISSION_PAGE);
  missions.value = list;
  allMissionsLoaded.value = done;
}

const reload = () => {
  void load().catch((cause: unknown) => {
    error.value = apiErrorMessage(cause, 'Frontier data could not be loaded');
  });
};
reload();
const unsubscribers = [
  wsClient.on('world_mission_completed', reload),
  wsClient.on('research_completed', reload),
  wsClient.onReconnected(reload),
];
onUnmounted(() => {
  for (const unsubscribe of unsubscribers) unsubscribe();
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-auto px-[18px] py-4">
    <section>
      <h3 class="mb-2 text-xs uppercase tracking-[0.28em] text-cyan-300/70">Unknown frontier</h3>
      <p v-if="frontier" class="mb-2 text-xs text-ui-muted">
        Expeditions
        <span class="ui-num text-ui-text"
          >{{ frontier.expeditions.active }}/{{ frontier.expeditions.limit }}</span
        >
      </p>
      <p v-if="exploreBlocker === 'research'" class="mb-2 text-xs text-ui-amber">
        Requires
        <button
          type="button"
          class="text-ui-cyan hover:underline"
          @click="research.openView('long_range_survey')"
        >
          Long-Range Survey</button
        >.
      </p>
      <p v-else-if="exploreBlocker" class="mb-2 text-xs text-ui-amber">{{ exploreBlocker }}</p>
      <p class="text-xs text-ui-muted">
        Click an unknown sector at the edge of the map to launch a voyager drone.
      </p>
    </section>

    <section>
      <h3 class="mb-2 text-xs uppercase tracking-[0.28em] text-cyan-300/70">Colonization</h3>
      <p class="mb-2 text-xs text-ui-muted">
        Build a settler, then click a free slot on the map to found a colony.
      </p>
      <p v-if="frontier" class="mb-2 text-xs text-ui-muted">
        Colonies
        <span class="ui-num text-ui-text"
          >{{ frontier.colonization.stations }}/{{ frontier.colonization.limit }}</span
        >
      </p>
      <p v-if="colonyLimitReached" class="mb-2 text-xs text-ui-amber">
        Colony limit reached. Raise it with
        <button
          type="button"
          class="text-ui-cyan hover:underline"
          @click="research.openView('colony_logistics')"
        >
          Colony Logistics</button
        >.
      </p>
    </section>

    <section>
      <h3 class="mb-2 text-xs uppercase tracking-[0.28em] text-cyan-300/70">Missions</h3>
      <p v-if="error" class="ui-error mb-2">{{ error }}</p>
      <div class="space-y-2">
        <div
          v-for="mission in missions"
          :key="mission.id"
          class="rounded border border-ui-line bg-white/3 p-2"
        >
          <div class="flex justify-between text-xs text-ui-text">
            <span>{{ mission.missionType }}</span
            ><span>{{ mission.status }}</span>
          </div>
          <div class="text-xs text-ui-muted">
            {{ mission.spacecraftName }} → {{ mission.targetSectorX }}, {{ mission.targetSectorY }}
          </div>
        </div>
        <p v-if="missions.length === 0" class="text-xs text-ui-dim">No missions yet.</p>
        <LoadMoreButton
          v-if="!allMissionsLoaded && missions.length >= MISSION_PAGE"
          :load="loadOlderMissions"
        />
      </div>
    </section>
  </div>
</template>
