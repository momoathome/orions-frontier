<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import type { Contract } from '@orions-frontier/shared';
import { useResearchStore } from '../research/index.js';
import { useStationStore, type StationSection } from '../station/index.js';
import { describeTarget } from '../../shared/lib/contract-text.js';
import ContractBoard from './ContractBoard.vue';
import ContractProgress from './ContractProgress.vue';
import { useContractStore } from './store.js';

const { activeStationId } = defineProps<{ activeStationId: string }>();
const emit = defineEmits<{ open: [stationId: string, section: StationSection] }>();
const store = useContractStore();
const research = useResearchStore();
const stationStore = useStationStore();
onUnmounted(store.start());

const open = ref(false);
const active = computed(() => [...store.fulfilled, ...store.running]);

/** Leads to where the contract is worked on. */
function show({ target }: Contract) {
  open.value = false;
  switch (target.kind) {
    case 'mining':
      emit('open', activeStationId, 'logistics');
      return;
    case 'research':
      research.openView(target.key);
      return;
    case 'building':
      stationStore.state.focusBuilding = target.upgrades[0]?.key ?? null;
      emit('open', target.stationId, 'buildings');
      return;
    case 'defense':
      emit('open', target.stationId, 'defense');
      return;
    case 'shipyard': {
      const own = stationStore.state.stations.some(({ id }) => id === target.stationId);
      stationStore.state.focusShip = target.spacecraftKey;
      emit('open', own ? target.stationId : activeStationId, 'fleet');
    }
  }
}
</script>

<template>
  <section
    v-if="store.state.board?.unlocked"
    class="ui-card flex flex-col gap-2.5"
    aria-label="Orion Relay"
  >
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-semibold text-ui-bright">Orion Relay</h2>
      <span class="text-xs text-ui-muted"
        >{{ store.state.board.accepted }} of {{ store.state.board.limit }} accepted today</span
      >
    </div>
    <ul v-if="active.length > 0" class="flex flex-col gap-2.5">
      <li v-for="contract in active" :key="contract.id" class="flex flex-col gap-1">
        <button
          type="button"
          class="text-left text-[13px] text-ui-text hover:text-ui-cyan hover:underline"
          @click="contract.state === 'running' ? show(contract) : (open = true)"
        >
          {{ describeTarget(contract.target, contract.station).text }}
        </button>
        <ContractProgress :contract="contract" />
      </li>
    </ul>
    <button
      type="button"
      class="ui-btn h-8 px-3 text-xs"
      :class="{ 'ui-btn-primary': store.fulfilled.length > 0 }"
      @click="open = true"
    >
      {{ store.fulfilled.length > 0 ? 'Collect reward' : 'Open contracts' }}
    </button>
  </section>
  <ContractBoard
    v-if="open"
    :active-station-id="activeStationId"
    @close="open = false"
    @show="show"
  />
</template>
