<script setup lang="ts">
import { computed, ref } from 'vue';
import { entriesOf, type Contract } from '@orions-frontier/shared';
import { useStationStore } from '../station/index.js';
import { describeReward, describeTarget } from '../../shared/lib/contract-text.js';
import { formatDuration } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { shipName } from '../../shared/lib/names.js';
import CostList from '../../shared/ui/CostList.vue';
import ContractProgress from './ContractProgress.vue';
import { BLOCKER_TEXT, relayMessage, STATE_TEXT } from './relay-text.js';
import { useContractStore } from './store.js';

const { contract, activeStationId } = defineProps<{
  contract: Contract;
  activeStationId: string;
}>();
const emit = defineEmits<{ show: [contract: Contract] }>();
const store = useContractStore();
const stationStore = useStationStore();

const text = computed(() => describeTarget(contract.target, contract.station));
const reward = computed(() => ({
  costs: entriesOf(contract.reward.resources).map(([resourceKey, amount]) => ({
    resourceKey,
    amount,
  })),
  ship: contract.reward.spacecraft,
  note: describeReward(contract.reward).note,
}));
const over = computed(() => ['collected', 'returned', 'expired', 'lost'].includes(contract.state));
const collectWithin = computed(() =>
  formatDuration((Date.parse(contract.collectUntil ?? '') - live.now) / 3_600_000)
);
const busy = computed(() => store.state.busy !== null);
const error = computed(() =>
  store.state.error?.id === contract.id ? store.state.error.text : null
);

const confirmReturn = ref(false);
const picked = ref<string | null>(null);
const stationId = computed({
  get: () => picked.value ?? activeStationId,
  set: (id) => (picked.value = id),
});
function giveBack() {
  confirmReturn.value = false;
  void store.giveBack(contract);
}
</script>

<template>
  <li
    class="flex flex-col gap-2.5 rounded-lg border bg-ui-card p-3"
    :class="[
      contract.state === 'fulfilled' ? 'border-ui-green' : 'border-ui-line-strong',
      { 'opacity-60': over },
    ]"
  >
    <div class="flex items-center justify-between gap-2 text-xs">
      <span class="ui-label">{{ text.kind }}</span>
      <span :class="contract.state === 'fulfilled' ? 'text-ui-green' : 'text-ui-muted'">{{
        contract.state === 'offered' ? `${contract.hours} h to fulfil` : STATE_TEXT[contract.state]
      }}</span>
    </div>
    <div class="flex flex-col gap-1">
      <h3 class="font-semibold text-ui-bright">{{ text.text }}</h3>
      <p v-if="text.note" class="text-[13px] text-ui-soft">{{ text.note }}</p>
      <p v-if="!over" class="text-xs text-ui-muted italic">“{{ relayMessage(contract.target) }}”</p>
    </div>
    <ContractProgress
      v-if="contract.state !== 'offered' || contract.progress.current > 0"
      :contract="contract"
    />
    <div class="flex flex-1 flex-col justify-end gap-1">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="text-xs text-ui-muted">Reward</span>
        <span v-if="reward.ship" class="text-[13px] text-ui-text"
          >{{ reward.ship.amount }}× {{ shipName(reward.ship.key) }}</span
        >
        <CostList :costs="reward.costs" />
      </div>
      <p v-if="reward.note" class="text-xs text-ui-muted">{{ reward.note }}</p>
    </div>

    <template v-if="contract.state === 'fulfilled'">
      <p v-if="contract.collectUntil" class="text-xs text-ui-muted">
        Collect within {{ collectWithin }}
      </p>
      <label
        v-if="stationStore.state.stations.length > 1"
        class="flex items-center gap-2 text-xs text-ui-muted"
      >
        Deliver to
        <select v-model="stationId" class="ui-input h-8 min-w-0 flex-1 text-xs">
          <option v-for="own in stationStore.state.stations" :key="own.id" :value="own.id">
            {{ own.name }}
          </option>
        </select>
      </label>
    </template>
    <p v-if="error" class="text-xs text-ui-red" role="alert">{{ error }}</p>

    <button
      v-if="contract.state === 'offered'"
      type="button"
      class="ui-btn h-8 px-3 text-xs"
      :class="{ 'ui-btn-primary': !contract.blocker }"
      :disabled="contract.blocker !== null || busy"
      @click="store.accept(contract)"
    >
      {{ contract.blocker ? BLOCKER_TEXT[contract.blocker] : 'Accept' }}
    </button>
    <button
      v-else-if="contract.state === 'fulfilled'"
      type="button"
      class="ui-btn ui-btn-primary h-8 px-3 text-xs"
      :disabled="busy"
      @click="store.collect(contract, stationId)"
    >
      Collect reward
    </button>
    <div v-else-if="contract.state === 'running'" class="flex gap-2">
      <template v-if="confirmReturn">
        <span class="flex-1 self-center text-xs text-ui-soft"
          >Return it? Its place for the day stays used.</span
        >
        <button type="button" class="ui-btn ui-btn-danger h-8 px-3 text-xs" @click="giveBack">
          Return
        </button>
        <button type="button" class="ui-btn h-8 px-3 text-xs" @click="confirmReturn = false">
          Keep
        </button>
      </template>
      <template v-else>
        <button
          type="button"
          class="ui-btn h-8 flex-1 px-3 text-xs"
          @click="emit('show', contract)"
        >
          Show
        </button>
        <button
          type="button"
          class="ui-btn h-8 px-3 text-xs"
          :disabled="busy"
          @click="confirmReturn = true"
        >
          Return
        </button>
      </template>
    </div>
  </li>
</template>
