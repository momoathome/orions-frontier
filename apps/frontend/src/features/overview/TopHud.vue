<script setup lang="ts">
import { computed } from 'vue';
import { useLogbookStore } from '../logbook/index.js';
import { EnvelopeIcon, useMessagesStore } from '../messages/index.js';
import { useAllianceCombats, useAllianceStore } from '../alliance/index.js';
import { useResearchStore } from '../research/index.js';
import AccountMenu from './AccountMenu.vue';
import StationSwitcher from './StationSwitcher.vue';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{
  logbook: [];
  ranking: [];
  alliance: [];
  achievements: [];
  news: [];
  feedback: [];
  settings: [];
  open: [stationId: string];
}>();
const logbook = useLogbookStore();
const messages = useMessagesStore();
const allianceStore = useAllianceStore();
void allianceStore.refreshAlliance();
const allianceTag = computed(() => allianceStore.state.mine?.alliance?.tag ?? null);
const { incoming: memberAttacks } = useAllianceCombats();
const research = useResearchStore();

const runningResearch = computed(() => {
  const tech = research.running[0];
  return tech?.completesAt
    ? {
        name: tech.definition.name,
        countdown: formatCountdown(Date.parse(tech.completesAt), live.now),
      }
    : null;
});
</script>

<template>
  <header
    class="flex h-[72px] shrink-0 items-center gap-4 border-b border-ui-line bg-ui-panel px-5 text-left"
  >
    <span
      class="flex w-24 shrink-0 flex-col text-[11px] leading-tight font-semibold tracking-[0.2em] text-ui-dim uppercase"
    >
      <span>Orion's</span><span>Frontier</span>
    </span>
    <!-- Name and stock belong to one station; the switcher opens the list of all of them. -->
    <StationSwitcher :station-id="stationId" @open="(id) => emit('open', id)" />

    <nav class="ml-auto flex shrink-0 items-center gap-3">
      <!-- Below 1920px the labels collapse to icons so five resources keep their room. -->
      <div class="ui-btn-group">
        <button
          type="button"
          class="ui-btn"
          :title="runningResearch ? `${runningResearch.name} in progress` : 'Research'"
          @click="research.openView()"
        >
          <span
            class="ui-mask-icon size-4 mask-[url(/assets/navigation/research.webp)]"
            aria-hidden="true"
          />
          <span class="sr-only min-[1920px]:not-sr-only">Research</span>
          <span v-if="runningResearch" class="ui-num text-xs text-ui-amber">{{
            runningResearch.countdown
          }}</span>
        </button>
        <button type="button" class="ui-btn" title="Logbook" @click="emit('logbook')">
          <span
            class="ui-mask-icon size-4 mask-[url(/assets/navigation/logbook.webp)]"
            aria-hidden="true"
          />
          <span class="sr-only min-[1920px]:not-sr-only">Logbook</span>
          <span
            v-if="logbook.unseenLogbook.length > 0"
            class="ui-num rounded-full bg-[#10333c] px-1.5 py-0.5 text-xs text-ui-cyan"
          >
            {{ logbook.unseenLogbook.length }}<span class="sr-only"> new</span>
          </span>
        </button>
        <button type="button" class="ui-btn" title="Messages" @click="messages.openView()">
          <EnvelopeIcon class="size-4" />
          <span class="sr-only min-[1920px]:not-sr-only">Messages</span>
          <span
            v-if="messages.state.list.unread > 0"
            class="ui-num rounded-full bg-[#10333c] px-1.5 py-0.5 text-xs text-ui-cyan"
          >
            {{ messages.state.list.unread }}<span class="sr-only"> unread</span>
          </span>
        </button>
        <button type="button" class="ui-btn" title="Alliance" @click="emit('alliance')">
          <!-- Three linked stations around a star: an alliance across the void. -->
          <svg
            class="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M10.6 5.6 5.4 15.9M13.4 5.6l5.2 10.3M6.6 19h10.8" stroke-dasharray="2 2.2" />
            <circle cx="12" cy="3.8" r="2" />
            <circle cx="4.3" cy="18.6" r="2" />
            <circle cx="19.7" cy="18.6" r="2" />
            <path
              d="M12 9.6l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z"
              fill="currentColor"
              stroke="none"
            />
          </svg>
          <span v-if="allianceTag" class="ui-num text-violet-300">[{{ allianceTag }}]</span>
          <span v-else class="sr-only min-[1920px]:not-sr-only">Alliance</span>
          <span
            v-if="allianceStore.pendingRequests > 0"
            class="ui-num rounded-full bg-[#10333c] px-1.5 py-0.5 text-xs text-ui-cyan"
          >
            {{ allianceStore.pendingRequests }}<span class="sr-only"> open requests</span>
          </span>
          <span
            v-if="memberAttacks.length > 0"
            class="ui-num rounded-full bg-rose-500/20 px-1.5 py-0.5 text-xs text-rose-300"
          >
            {{ memberAttacks.length }}<span class="sr-only"> members under attack</span>
          </span>
        </button>
      </div>
      <AccountMenu
        @ranking="emit('ranking')"
        @achievements="emit('achievements')"
        @news="emit('news')"
        @feedback="emit('feedback')"
        @settings="emit('settings')"
      />
    </nav>
  </header>
</template>
