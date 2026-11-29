<script setup lang="ts">
import { computed, ref } from 'vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { SUPERSTRUCTURE_NAMES, wreckVariant } from '../../shared/lib/wrecks.js';

export interface AdminWreck {
  kind: 'freighter' | 'ruin' | 'megastructure';
  x: number;
  y: number;
  sectorX: number;
  sectorY: number;
  ring: number;
  discovered: boolean;
}

defineProps<{ scannerBypass: boolean; busy: boolean; error: string | null }>();
const emit = defineEmits<{ toggleScanner: []; go: [wreck: AdminWreck] }>();

const VARIANT_NAMES: Record<AdminWreck['kind'], readonly string[]> = {
  freighter: ['Container hauler', 'Tanker', 'Bulk carrier'],
  ruin: ['Ring station', 'Cross outpost', 'Spindle habitat'],
  megastructure: SUPERSTRUCTURE_NAMES,
};
const nameOf = (wreck: AdminWreck) => VARIANT_NAMES[wreck.kind][wreckVariant(wreck)] ?? wreck.kind;
// Freighters are common; landmarks are what is hard to find.
const FILTERS = [
  { value: 'landmarks', label: 'Ruins and superstructures' },
  ...(['megastructure', 'ruin', 'freighter'] as const).flatMap((kind) =>
    VARIANT_NAMES[kind].map((name) => ({ value: name, label: name }))
  ),
];
const LIST_LIMIT = 60;

const open = ref(false);
const wrecks = ref<AdminWreck[] | null>(null);
const loadError = ref<string | null>(null);
const filter = ref('landmarks');

const shown = computed(() =>
  (wrecks.value ?? [])
    .filter((wreck) =>
      filter.value === 'landmarks' ? wreck.kind !== 'freighter' : nameOf(wreck) === filter.value
    )
    .slice(0, LIST_LIMIT)
);

async function toggle() {
  open.value = !open.value;
  if (!open.value || wrecks.value) return;
  try {
    const { wrecks: list } = await apiClient.get<{ wrecks: AdminWreck[] }>('/admin/wrecks', {
      params: { radius: 8 },
    });
    wrecks.value = list.sort((a, b) => a.ring - b.ring);
  } catch (error) {
    loadError.value = apiErrorMessage(error, 'Could not load wrecks');
  }
}
</script>

<template>
  <div class="flex flex-col items-start gap-2">
    <button
      type="button"
      class="ui-btn h-8 bg-ui-panel/80 px-3 text-xs"
      :class="scannerBypass ? 'border-ui-amber text-ui-amber' : ''"
      :aria-expanded="open"
      @click.stop="toggle"
    >
      Admin
    </button>
    <div
      v-if="open"
      class="flex w-72 cursor-default flex-col gap-2 rounded-md border border-ui-line bg-ui-panel/90 p-2 text-xs backdrop-blur-sm"
      @click.stop
    >
      <button
        type="button"
        class="ui-btn h-7 px-2"
        :class="scannerBypass ? 'border-ui-amber text-ui-amber' : ''"
        @click="emit('toggleScanner')"
      >
        Scanner {{ scannerBypass ? 'off' : 'on' }}
      </button>
      <label class="flex flex-col gap-1 text-ui-muted">
        Wrecks within ring 8
        <select v-model="filter" class="ui-input">
          <option v-for="option in FILTERS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
      <p v-if="loadError" class="text-ui-red">{{ loadError }}</p>
      <p v-else-if="!wrecks" class="text-ui-muted">Loading…</p>
      <p v-else-if="shown.length === 0" class="text-ui-muted">None in range</p>
      <ul v-else class="flex max-h-80 flex-col gap-1 overflow-y-auto">
        <li v-for="wreck in shown" :key="`${wreck.x}:${wreck.y}`">
          <button
            type="button"
            class="ui-btn h-7 w-full justify-between px-2 text-left"
            :disabled="busy"
            @click="emit('go', wreck)"
          >
            <span>{{ nameOf(wreck) }}</span>
            <span class="text-ui-muted">
              {{ wreck.sectorX }}:{{ wreck.sectorY }} · ring {{ wreck.ring }}
              {{ wreck.discovered ? '' : '· locked' }}
            </span>
          </button>
        </li>
      </ul>
      <p v-if="error" class="text-ui-red">{{ error }}</p>
    </div>
  </div>
</template>
