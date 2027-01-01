<script setup lang="ts">
import { computed } from 'vue';
import type { Contract } from '@orions-frontier/shared';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import UiModal from '../../shared/ui/UiModal.vue';
import ContractCard from './ContractCard.vue';
import { useContractStore } from './store.js';

const { activeStationId } = defineProps<{ activeStationId: string }>();
const emit = defineEmits<{ close: []; show: [contract: Contract] }>();
const { state } = useContractStore();

const today = computed(() => state.board?.contracts.filter((c) => c.today) ?? []);
const earlier = computed(() => state.board?.contracts.filter((c) => !c.today) ?? []);
</script>

<template>
  <UiModal v-if="state.board" title="Orion Relay" size="lg" @close="emit('close')">
    <template #subtitle>
      <p class="text-[13px] text-ui-muted">
        {{ state.board.accepted }} of {{ state.board.limit }} accepted today · new offers in
        <span class="ui-num">{{
          formatCountdown(Date.parse(state.board.nextOffersAt), live.now)
        }}</span>
      </p>
    </template>
    <div class="flex flex-col gap-5">
      <p class="text-[13px] text-ui-soft">
        The Relay has posted contracts since long before you came. Nobody knows who pays for them.
        Mining and ships count from the moment you accept.
      </p>
      <section v-if="earlier.length > 0" class="flex flex-col gap-2">
        <h3 class="ui-label">From earlier days</h3>
        <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <ContractCard
            v-for="contract in earlier"
            :key="contract.id"
            :contract="contract"
            :active-station-id="activeStationId"
            @show="emit('show', $event)"
          />
        </ul>
      </section>
      <section class="flex flex-col gap-2">
        <h3 class="ui-label">Today</h3>
        <p v-if="today.length === 0" class="text-ui-muted">
          Nothing that fits your station right now. Come back later.
        </p>
        <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <ContractCard
            v-for="contract in today"
            :key="contract.id"
            :contract="contract"
            :active-station-id="activeStationId"
            @show="emit('show', $event)"
          />
        </ul>
      </section>
    </div>
  </UiModal>
</template>
