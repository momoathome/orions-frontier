<script setup lang="ts">
import { computed } from 'vue';
import type { AdminStation } from '@orions-frontier/shared';
import { resourceColor, resourceName } from '../../shared/lib/resources.js';
import AdminBlock from './AdminBlock.vue';
import { formatCount, formatDateTime } from './format.js';
import LevelList from './LevelList.vue';
import { shipName, upgradeName } from '../../shared/lib/names.js';
import StationActions from './StationActions.vue';

const { station } = defineProps<{ station: AdminStation }>();
/** Load the page again: after an action, or behind its window that is still open. */
const emit = defineEmits<{ changed: []; stale: [] }>();

const position = computed(() => {
  const { x, y, integrity, maxIntegrity } = station;
  return `At ${Math.round(x)}, ${Math.round(y)} · integrity ${formatCount(integrity)} of ${formatCount(maxIntegrity)}`;
});
const mapLink = computed(() => ({ path: '/map', query: { x: station.x, y: station.y } }));
const resources = computed(() =>
  station.resources.map(({ key, amount }) => ({
    key,
    name: resourceName(key),
    amount: formatCount(Math.floor(amount)),
    bar: {
      width: `${Math.min(100, (amount / station.storageCapacity) * 100)}%`,
      backgroundColor: resourceColor(key),
    },
  }))
);
const buildings = computed(() =>
  station.buildings.map(({ key, ...rest }) => ({ name: upgradeName('building', key), ...rest }))
);
const defense = computed(() =>
  station.defense.map(({ key, ...rest }) => ({ name: upgradeName('defense', key), ...rest }))
);
const fleet = computed(() =>
  station.fleet.map(({ key, free, bound }) => ({ key, name: shipName(key), free, bound }))
);
const orders = computed(() =>
  station.buildOrders.map(({ key, amount, endsAt }) => ({
    id: `${key}-${endsAt}`,
    text: `${amount} × ${shipName(key)} until ${formatDateTime(endsAt)}`,
  }))
);
const queue = computed(() =>
  station.queue.map(({ kind, key, targetLevel }) => `${upgradeName(kind, key)} ${targetLevel}`)
);
</script>

<template>
  <AdminBlock :title="station.name" :note="position">
    <div class="flex flex-wrap items-center gap-3">
      <router-link :to="mapLink" class="text-[13px] text-ui-cyan hover:underline">
        Show on the map ›
      </router-link>
      <StationActions
        :station-id="station.id"
        :station-name="station.name"
        @changed="emit('changed')"
        @stale="emit('stale')"
      />
    </div>
    <div class="grid grid-cols-4 gap-6 border-t border-ui-line pt-3">
      <section>
        <h3 class="mb-1.5 text-xs text-ui-muted">
          Resources, up to {{ formatCount(station.storageCapacity) }} each
        </h3>
        <ul class="flex flex-col gap-2 text-[13px]">
          <li v-for="resource in resources" :key="resource.key">
            <span class="flex justify-between">
              {{ resource.name }}
              <span class="ui-num text-ui-bright">{{ resource.amount }}</span>
            </span>
            <span class="ui-bar mt-1 block" aria-hidden="true">
              <span class="block h-full" :style="resource.bar" />
            </span>
          </li>
        </ul>
      </section>
      <section>
        <h3 class="mb-1 text-xs text-ui-muted">Buildings</h3>
        <LevelList :items="buildings" empty="None" />
      </section>
      <section>
        <h3 class="mb-1 text-xs text-ui-muted">Defense</h3>
        <LevelList :items="defense" empty="None" />
      </section>
      <section>
        <h3 class="mb-1 text-xs text-ui-muted">Fleet</h3>
        <p v-if="fleet.length === 0" class="text-[13px] text-ui-muted">No ships</p>
        <table v-else class="w-full border-collapse text-left text-[13px]">
          <thead class="text-xs text-ui-muted">
            <tr>
              <th class="font-normal" scope="col">Ship</th>
              <th class="text-right font-normal" scope="col">Free</th>
              <th class="text-right font-normal" scope="col">Bound</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="ship in fleet" :key="ship.key">
              <th class="py-0.5 font-normal" scope="row">{{ ship.name }}</th>
              <td class="ui-num py-0.5 text-right text-ui-bright">{{ ship.free }}</td>
              <td class="ui-num py-0.5 text-right">{{ ship.bound }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
    <p v-if="orders.length > 0" class="text-[13px] text-ui-soft">
      <span class="text-ui-muted">Shipyard:</span>
      <span v-for="order in orders" :key="order.id" class="ml-2">{{ order.text }}</span>
    </p>
    <p v-if="queue.length > 0" class="text-[13px] text-ui-soft">
      <span class="text-ui-muted">Queued:</span> {{ queue.join(', ') }}
    </p>
  </AdminBlock>
</template>
