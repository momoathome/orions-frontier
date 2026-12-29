<script setup lang="ts">
import { LegalLinks } from '../legal/index.js';
import { computed, onMounted, onUnmounted, useTemplateRef } from 'vue';
import { useAuthStore } from '../auth/index.js';
import { FeedbackIcon } from '../feedback/index.js';
import { useLogbookStore } from '../logbook/index.js';
import { EnvelopeIcon, useMessagesStore } from '../messages/index.js';
import { useRankingStore } from '../ranking/index.js';
import { useAllianceCombats, useAllianceStore } from '../alliance/index.js';
import { useResearchStore } from '../research/index.js';
import StationSwitcher from './StationSwitcher.vue';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{
  logbook: [];
  ranking: [];
  alliance: [];
  achievements: [];
  feedback: [];
  settings: [];
  open: [stationId: string];
}>();
const logbook = useLogbookStore();
const messages = useMessagesStore();
const rankingStore = useRankingStore();
const allianceStore = useAllianceStore();
void allianceStore.refreshAlliance();
const allianceTag = computed(() => allianceStore.state.mine?.alliance?.tag ?? null);
const { incoming: memberAttacks } = useAllianceCombats();
const research = useResearchStore();

const rank = computed(() => rankingStore.state.ranking?.me ?? null);

const accountMenu = useTemplateRef<HTMLDetailsElement>('accountMenu');
// Pointer, not focus: Safari does not focus a clicked button, so focusout would close too early.
const closeOutside = (event: Event) => {
  if (!(event.target instanceof Node && accountMenu.value?.contains(event.target))) {
    accountMenu.value?.removeAttribute('open');
  }
};
const closeOnEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape') accountMenu.value?.removeAttribute('open');
};
onMounted(() => {
  document.addEventListener('pointerdown', closeOutside);
  document.addEventListener('keydown', closeOnEscape);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', closeOutside);
  document.removeEventListener('keydown', closeOnEscape);
});
function pick(action: () => void) {
  accountMenu.value?.removeAttribute('open');
  action();
}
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
      <!-- Below 1680px (every MacBook) the labels collapse to icons so five resources keep their room. -->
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
          <span class="sr-only min-[1680px]:not-sr-only">Research</span>
          <span v-if="runningResearch" class="ui-num text-xs text-ui-amber">{{
            runningResearch.countdown
          }}</span>
        </button>
        <button type="button" class="ui-btn" title="Logbook" @click="emit('logbook')">
          <span
            class="ui-mask-icon size-4 mask-[url(/assets/navigation/logbook.webp)]"
            aria-hidden="true"
          />
          <span class="sr-only min-[1680px]:not-sr-only">Logbook</span>
          <span
            v-if="logbook.unseenLogbook.length > 0"
            class="ui-num rounded-full bg-[#10333c] px-1.5 py-0.5 text-xs text-ui-cyan"
          >
            {{ logbook.unseenLogbook.length }}<span class="sr-only"> new</span>
          </span>
        </button>
        <button type="button" class="ui-btn" title="Messages" @click="messages.openView()">
          <EnvelopeIcon class="size-4" />
          <span class="sr-only min-[1680px]:not-sr-only">Messages</span>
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
          <span v-else class="sr-only min-[1680px]:not-sr-only">Alliance</span>
          <span
            v-if="memberAttacks.length > 0"
            class="ui-num rounded-full bg-rose-500/20 px-1.5 py-0.5 text-xs text-rose-300"
          >
            {{ memberAttacks.length }}<span class="sr-only"> members under attack</span>
          </span>
        </button>
        <button
          type="button"
          class="ui-btn"
          :title="
            rank ? `Rank ${rank.rank} of ${rankingStore.state.ranking?.totalPlayers}` : 'Ranking'
          "
          @click="emit('ranking')"
        >
          <span
            class="ui-mask-icon size-5 mask-[url(/assets/navigation/ranking.webp)]"
            aria-hidden="true"
          />
          <span class="sr-only min-[1680px]:not-sr-only">Ranking</span>
          <span v-if="rank" class="ui-num text-ui-bright">#{{ rank.rank }}</span>
        </button>
        <button type="button" class="ui-btn" title="Achievements" @click="emit('achievements')">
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
            <path d="M12 2l6.5 3.75v7.5L12 17l-6.5-3.75v-7.5z" />
            <path d="M12 6.4l1 2.1 2.2.3-1.6 1.6.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.6 2.2-.3z" />
            <path d="M8.5 15.5L7 22l5-2.5L17 22l-1.5-6.5" />
          </svg>
          <span class="sr-only min-[1680px]:not-sr-only">Achievements</span>
        </button>
        <button type="button" class="ui-btn" title="Feedback" @click="emit('feedback')">
          <FeedbackIcon class="size-4" />
          <span class="sr-only min-[1680px]:not-sr-only">Feedback</span>
        </button>
      </div>
      <!-- Settings and logout share one menu; a click outside or Escape closes it. -->
      <details ref="accountMenu" class="ui-menu relative">
        <summary
          class="ui-btn w-10 cursor-pointer list-none justify-center px-0 [&::-webkit-details-marker]:hidden"
          aria-label="Account"
          title="Account"
        >
          <svg
            class="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0" />
          </svg>
        </summary>
        <div
          class="absolute right-0 z-50 mt-1 flex w-44 flex-col gap-1 rounded-lg border border-ui-line-strong bg-ui-panel p-1 shadow-xl shadow-black/40"
        >
          <p class="truncate px-2 py-1 text-xs text-ui-dim">{{ useAuthStore().user?.username }}</p>
          <button
            type="button"
            class="ui-btn justify-start gap-2"
            @click="pick(() => emit('settings'))"
          >
            <svg
              class="size-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
              />
              <circle cx="12" cy="12" r="3" />
            </svg>
            Settings
          </button>
          <!-- App.vue sends the player to the login once the token is cleared. -->
          <button
            type="button"
            class="ui-btn justify-start gap-2"
            @click="pick(() => useAuthStore().logout())"
          >
            <svg
              class="size-4 shrink-0"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M6.5 2.5h-3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3" />
              <path d="M10.5 11 13.5 8l-3-3" />
              <path d="M13.5 8h-7" />
            </svg>
            Log out
          </button>
          <LegalLinks new-tab class="px-2 py-1 text-xs" />
        </div>
      </details>
    </nav>
  </header>
</template>
