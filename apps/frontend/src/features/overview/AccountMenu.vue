<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import { useAchievementStore } from '../achievements/index.js';
import { useAuthStore } from '../auth/index.js';
import { FeedbackIcon, useFeedbackStore } from '../feedback/index.js';
import { LegalLinks } from '../legal/index.js';
import { useRankingStore } from '../ranking/index.js';
import InfluenceCount from './InfluenceCount.vue';

/** The player's rank and Influence in the header; a click opens what belongs to the account. */
const emit = defineEmits<{ ranking: []; achievements: []; news: []; feedback: []; settings: [] }>();

const auth = useAuthStore();
const rankingStore = useRankingStore();
const achievements = useAchievementStore();
const feedback = useFeedbackStore();
const me = computed(() => rankingStore.state.ranking?.me ?? null);
const label = computed(
  () =>
    (me.value
      ? `Account, rank ${me.value.rank}, ${me.value.influence.toLocaleString('en-US')} Influence`
      : 'Account') + (feedback.unread > 0 ? ', new answer to your feedback' : '')
);
const unlocked = computed(() => achievements.lines.filter((line) => line.tier > 0).length);

const open = ref(false);
const root = useTemplateRef<HTMLDivElement>('root');
// Pointer, not focus: Safari does not focus a clicked button, so focusout would close too early.
const closeOutside = (event: Event) => {
  if (!(event.target instanceof Node && root.value?.contains(event.target))) open.value = false;
};
const closeOnEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape') open.value = false;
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
  open.value = false;
  action();
}
</script>

<template>
  <!-- A click outside or Escape closes it. -->
  <div ref="root" class="relative">
    <button
      type="button"
      class="flex h-10 cursor-pointer items-center gap-2.5 rounded-md border border-ui-line-strong bg-ui-card pr-2.5 pl-1 transition-colors select-none hover:border-ui-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-cyan"
      :aria-label="label"
      :title="label"
      aria-haspopup="true"
      :aria-expanded="open"
      aria-controls="account-menu"
      @click="open = !open"
    >
      <InfluenceCount v-if="me" :rank="me.rank" :influence="me.influence" :name="me.username" />
      <span v-else class="pl-2 text-[13px] font-semibold text-ui-bright">{{
        auth.user?.username
      }}</span>
      <span v-if="feedback.unread > 0" class="size-2 rounded-full bg-ui-cyan" aria-hidden="true" />
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
        class="size-3.5 shrink-0 fill-none stroke-current stroke-[1.5] text-ui-muted transition-transform"
        :class="{ 'rotate-180': open }"
      >
        <path d="m4 6 4 4 4-4" />
      </svg>
    </button>
    <Transition name="ui-drop">
      <div
        v-if="open"
        id="account-menu"
        class="absolute top-full right-0 z-50 mt-1 flex w-60 flex-col rounded-lg border border-ui-line-strong bg-ui-panel p-1 shadow-xl shadow-black/40"
      >
        <button type="button" class="ui-menu-item" @click="pick(() => emit('ranking'))">
          <span
            class="ui-mask-icon size-4 mask-[url(/assets/navigation/ranking.webp)]"
            aria-hidden="true"
          />
          Ranking
          <span v-if="me" class="ui-num ml-auto text-ui-amber">#{{ me.rank }}</span>
        </button>
        <button type="button" class="ui-menu-item" @click="pick(() => emit('achievements'))">
          <svg
            class="size-4 shrink-0"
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
          Achievements
          <span v-if="achievements.lines.length > 0" class="ui-num ml-auto text-ui-muted"
            >{{ unlocked }}/{{ achievements.lines.length }}</span
          >
        </button>
        <button type="button" class="ui-menu-item" @click="pick(() => emit('news'))">
          <!-- A megaphone. -->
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
            <path d="M3 10v4h4l10 5V5L7 10z" />
            <path d="M8 14.5V20h3v-4M20.5 10v4" />
          </svg>
          News
        </button>
        <button type="button" class="ui-menu-item" @click="pick(() => emit('feedback'))">
          <FeedbackIcon class="size-4 shrink-0" />
          Feedback
          <span v-if="feedback.unread > 0" class="ui-num ml-auto text-ui-cyan"
            >{{ feedback.unread }} new</span
          >
        </button>
        <hr class="my-1 border-ui-line" />
        <button type="button" class="ui-menu-item" @click="pick(() => emit('settings'))">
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
        <button type="button" class="ui-menu-item" @click="pick(() => auth.logout())">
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
        <LegalLinks new-tab class="px-2.5 py-1.5 text-xs" />
      </div>
    </Transition>
  </div>
</template>
