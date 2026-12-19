<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useLogbookStore } from '../logbook/index.js';
import { useStationStore } from '../station/index.js';
import { formatAgo } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import UiModal from '../../shared/ui/UiModal.vue';

const emit = defineEmits<{ logbook: [] }>();
// "Since your last visit" once per browser session, when the first logbook page brings news.
// Only that first page counts: entries that arrive while playing are not from the time away.
const SHOWN_KEY = 'away_summary_shown';
const logbook = useLogbookStore();
const stationStore = useStationStore();
const open = ref(false);

function showOnce() {
  if (!sessionStorage.getItem(SHOWN_KEY) && logbook.unseenLogbook.length > 0) open.value = true;
  sessionStorage.setItem(SHOWN_KEY, '1');
}
if (logbook.state.loaded) showOnce();
else watch(() => logbook.state.loaded, showOnce, { once: true });

// The logbook loads one page; a full page means there may be more.
const newCount = computed(() => {
  const count = logbook.unseenLogbook.length;
  return count >= logbook.state.logbook.length && count >= 100
    ? '100+ new entries'
    : `${count} new ${count === 1 ? 'entry' : 'entries'}`;
});
const recent = computed(() => logbook.unseenLogbook.slice(0, 5));
const multiStation = computed(() => stationStore.state.stations.length > 1);

function openLogbook() {
  open.value = false;
  emit('logbook');
}
</script>

<template>
  <UiModal v-if="open" title="Since your last visit" @close="open = false">
    <div class="flex flex-col gap-4 text-left">
      <p class="text-[13px] text-ui-soft">{{ newCount }} in your logbook.</p>
      <ul class="flex flex-col gap-2">
        <li v-for="entry in recent" :key="entry.id" class="flex flex-col">
          <span class="text-[13px] text-ui-text">{{ entry.summary }}</span>
          <span class="text-xs text-ui-dim">
            {{ formatAgo(Date.parse(entry.occurredAt), live.now) }}
            <template v-if="multiStation && entry.stationId">
              at {{ stationStore.stationName(entry.stationId) }}
            </template>
          </span>
        </li>
      </ul>
      <div class="flex justify-end gap-2">
        <button type="button" class="ui-btn" @click="openLogbook">Open logbook</button>
        <button type="button" class="ui-btn ui-btn-primary" @click="open = false">Continue</button>
      </div>
    </div>
  </UiModal>
</template>
