<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  botStrengths,
  type AdminBotArrivals,
  type AdminBotSettings,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import AddBots from './AddBots.vue';
import AdminBlock from './AdminBlock.vue';
import { formatCount, formatMinutes, typeLabel } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import OwnerName from './OwnerName.vue';
import PlaceLink from './PlaceLink.vue';

/** How new bots arrive, who has few of them in reach, and the button that adds some at once. */
const emit = defineEmits<{ added: [] }>();

const arrivals = useLoader(
  () => null,
  () => apiClient.get<AdminBotArrivals>('/admin/world/bots/settings')
);
defineExpose({ reload: () => void arrivals.refresh() });

/** What is typed; hours instead of minutes. An emptied field is ''. */
type Typed = number | '';
const form = reactive<{
  enabled: boolean;
  hours: Typed;
  nearPlayersShare: Typed;
  maxBots: Typed;
  weak: Typed;
  even: Typed;
  strong: Typed;
}>({
  enabled: true,
  hours: 0,
  nearPlayersShare: 0,
  maxBots: 0,
  weak: 0,
  even: 0,
  strong: 0,
});
const saving = ref(false);
const outcome = ref<{ text: string; failed: boolean } | null>(null);
watch(
  () => arrivals.state.data?.settings,
  (settings) => {
    if (!settings) return;
    const { enabled, intervalMinutes, nearPlayersShare, maxBots, mix } = settings;
    Object.assign(form, {
      enabled,
      hours: intervalMinutes / 60,
      nearPlayersShare,
      maxBots,
      ...mix,
    });
  }
);

const stateText = computed(() => {
  const data = arrivals.state.data;
  if (!data) return '';
  const { settings, bots, nextArrivalAt, slotsForBots } = data;
  const wait = nextArrivalAt && Math.max(0, Date.parse(nextArrivalAt) - Date.now()) / 60_000;
  const next = !settings.enabled
    ? 'No new ones arrive.'
    : bots >= settings.maxBots
      ? 'The limit is reached, so none arrive.'
      : slotsForBots === 0
        ? 'No free slot is left for bots.'
        : wait === null
          ? 'The next arrival is being planned.'
          : `Next arrival in ${formatMinutes(Number(wait))}.`;
  return `${formatCount(bots)} of at most ${formatCount(settings.maxBots)} bots. ${next}`;
});
const mixSum = computed(() => Number(form.weak) + Number(form.even) + Number(form.strong));
const FIELDS = [
  { key: 'hours', label: 'Hours between arrivals', min: 1, max: 168 },
  { key: 'nearPlayersShare', label: 'Near players, %', min: 0, max: 100 },
  { key: 'maxBots', label: 'Bots at most', min: 0, max: 500 },
] as const;

async function save() {
  saving.value = true;
  outcome.value = null;
  const settings: AdminBotSettings = {
    enabled: form.enabled,
    intervalMinutes: Number(form.hours) * 60,
    nearPlayersShare: Number(form.nearPlayersShare),
    maxBots: Number(form.maxBots),
    mix: { weak: Number(form.weak), even: Number(form.even), strong: Number(form.strong) },
  };
  try {
    await apiClient.put('/admin/world/bots/settings', settings);
    outcome.value = { text: 'Saved', failed: false };
    await arrivals.refresh();
  } catch (error) {
    outcome.value = { text: apiErrorMessage(error, 'The server did not answer'), failed: true };
  } finally {
    saving.value = false;
  }
}
function added() {
  void arrivals.refresh();
  emit('added');
}
</script>

<template>
  <LoadPanel v-slot="{ data }" :loader="arrivals">
    <AdminBlock title="Arrivals" :note="stateText">
      <form class="flex flex-wrap items-end gap-x-5 gap-y-3 text-[13px]" @submit.prevent="save">
        <label class="flex h-9 items-center gap-2">
          <input v-model="form.enabled" type="checkbox" />
          New bots arrive
        </label>
        <label v-for="field in FIELDS" :key="field.key" class="flex flex-col gap-1">
          <span class="text-ui-soft">{{ field.label }}</span>
          <input
            v-model.number="form[field.key]"
            type="number"
            class="ui-input w-32"
            required
            step="1"
            :min="field.min"
            :max="field.max"
          />
        </label>
        <fieldset class="flex flex-col gap-1">
          <legend class="sr-only">Mix of strengths</legend>
          <span class="text-ui-soft" aria-hidden="true">Mix of strengths, %</span>
          <span class="flex gap-3">
            <label v-for="key in botStrengths" :key="key" class="flex items-center gap-1.5">
              {{ typeLabel(key) }}
              <input
                v-model.number="form[key]"
                type="number"
                class="ui-input w-20"
                required
                step="1"
                min="0"
                max="100"
                :aria-invalid="mixSum !== 100"
              />
            </label>
          </span>
        </fieldset>
        <button type="submit" class="ui-btn ui-btn-primary" :disabled="saving || mixSum !== 100">
          {{ saving ? 'Saving…' : 'Save' }}
        </button>
        <p role="status" :class="outcome?.failed ? 'text-ui-red' : 'text-ui-green'">
          {{ outcome?.text }}
        </p>
      </form>
      <p v-if="mixSum !== 100" class="text-[13px] text-ui-orange" role="status">
        The mix adds up to {{ mixSum }} %, it must be 100 %.
      </p>
      <p class="text-[13px] text-ui-muted">
        A new interval counts from now. Lower values remove no bot. Two free slots in every sector
        stay for players.
      </p>
      <AddBots @added="added" />
      <div v-if="data.reach.stations > 0" class="flex flex-col gap-1 text-[13px]">
        <h3 class="text-xs text-ui-muted">
          Bot stations within {{ formatCount(data.reach.distance) }} of the stations of active
          players, fewest first
          <template v-if="data.reach.stations > data.reach.fewest.length">
            ({{ data.reach.fewest.length }} of {{ formatCount(data.reach.stations) }})
          </template>
        </h3>
        <ul class="grid gap-x-8 gap-y-1 sm:grid-cols-2">
          <li
            v-for="station in data.reach.fewest"
            :key="station.id"
            class="flex items-baseline gap-2"
          >
            <span class="ui-num w-6 text-right" :class="{ 'text-ui-orange': station.bots === 0 }">{{
              station.bots
            }}</span>
            <span>
              <PlaceLink :name="station.name" :x="station.x" :y="station.y" /> of
              <OwnerName :owner="station.owner" />
            </span>
          </li>
        </ul>
      </div>
    </AdminBlock>
  </LoadPanel>
</template>
