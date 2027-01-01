<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  type AdminAnnouncement,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { checkAnnouncement } from './action-form.js';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import { formatDateTime, toLocalInput } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import { useAction } from './use-action.js';

const PATH = '/admin/announcements';
const DAY_MS = 86_400_000;
type Action = 'create' | 'edit' | 'remove';

const announcements = useLoader(
  () => null,
  () => apiClient.get<AdminAnnouncement[]>(PATH)
);
const entries = computed(() =>
  (announcements.state.data ?? []).map((entry) => {
    const until = formatDateTime(entry.bannerUntil);
    const running = Date.parse(entry.bannerUntil) > Date.now();
    return {
      entry,
      running,
      kind: entry.body === '' ? 'Notice' : 'News',
      banner: running ? `Banner until ${until}` : `Banner ended ${until}`,
      created: formatDateTime(entry.createdAt),
    };
  })
);

const TEXTS: Record<Action, { title: string; button: string; explains: string; done: string }> = {
  create: {
    title: 'New message to all players',
    button: 'Publish',
    explains:
      'The headline shows as a banner above the game. With a text, the message also stays in the News window.',
    done: 'Published',
  },
  edit: {
    title: 'Edit message',
    button: 'Save',
    explains: 'A changed headline shows the banner again, also to players who closed it.',
    done: 'Saved',
  },
  remove: {
    title: 'Delete message',
    button: 'Delete',
    explains: 'The message disappears for all players, and cannot be brought back.',
    done: 'Deleted',
  },
};
/** The message an edit or a deletion is about. */
const target = shallowRef<AdminAnnouncement | null>(null);
const action = useAction<Action>({
  initial: () => ({
    name: target.value?.title ?? '',
    body: target.value?.body ?? '',
    until: toLocalInput(new Date(target.value?.bannerUntil ?? Date.now() + DAY_MS)),
  }),
  check: (key, form) => (key === 'remove' ? {} : checkAnnouncement(form, key === 'create')),
  send: (key, { name, body, until }) => {
    const path = `${PATH}/${target.value?.id}`;
    if (key === 'remove') return apiClient.delete(path);
    const message = { title: name, body, bannerUntil: new Date(until).toISOString() };
    return key === 'create' ? apiClient.post(PATH, message) : apiClient.put(path, message);
  },
  button: (key) => TEXTS[key].button,
  done: (key) => TEXTS[key].done,
  changed: () => void announcements.reload(),
  stale: () => void announcements.refresh(),
});
const { form, open, state } = action;
const text = computed(() => open.value && TEXTS[open.value]);
function start(key: Action, entry: AdminAnnouncement | null) {
  target.value = entry;
  action.start(key);
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="ui-btn ui-btn-primary"
        :disabled="state.sending"
        @click="start('create', null)"
      >
        New message
      </button>
      <ActionOutcome :outcome="state.outcome" />
    </div>
    <LoadPanel :loader="announcements">
      <p v-if="entries.length === 0" class="ui-card text-ui-muted">No messages yet.</p>
      <div v-else class="flex flex-col gap-3">
        <article
          v-for="{ entry, running, kind, banner, created } in entries"
          :key="entry.id"
          class="ui-card"
        >
          <header class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ui-muted">
            <span class="text-ui-text">{{ kind }}</span>
            <span>{{ created }}</span>
            <span :class="{ 'text-ui-green': running }">{{ banner }}</span>
            <span class="ml-auto flex gap-2">
              <button
                type="button"
                class="ui-btn h-8 px-3 text-xs"
                :disabled="state.sending"
                @click="start('edit', entry)"
              >
                Edit
              </button>
              <button
                type="button"
                class="ui-btn h-8 px-3 text-xs"
                :disabled="state.sending"
                @click="start('remove', entry)"
              >
                Delete
              </button>
            </span>
          </header>
          <h2 class="font-semibold text-ui-bright wrap-anywhere">{{ entry.title }}</h2>
          <p v-if="entry.body" class="max-w-[75ch] whitespace-pre-line wrap-anywhere">
            {{ entry.body }}
          </p>
        </article>
      </div>
    </LoadPanel>
    <ActionWindow
      v-if="text"
      v-model:name="form.name"
      :action="action"
      :title="text.title"
      :button="text.button"
      :explains="text.explains"
      :hint="open === 'remove' ? target?.title : 'If you name a time, name its time zone as well.'"
      :name-max="open === 'remove' ? 0 : ANNOUNCEMENT_TITLE_MAX"
      name-label="Headline"
      :danger="open === 'remove'"
    >
      <template v-if="open !== 'remove'">
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Text (optional)</span>
          <textarea
            v-model="form.body"
            class="ui-input h-40 resize-y py-2.5 leading-relaxed"
            :maxlength="ANNOUNCEMENT_BODY_MAX"
          />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Show the banner until (your local time)</span>
          <input
            v-model="form.until"
            type="datetime-local"
            class="ui-input"
            required
            :aria-invalid="state.fieldErrors.until !== undefined"
            aria-describedby="action-until-error"
            @input="action.clearError('until')"
          />
          <span id="action-until-error" class="text-[13px] text-ui-red empty:hidden" role="alert">{{
            state.fieldErrors.until
          }}</span>
        </label>
      </template>
    </ActionWindow>
  </div>
</template>
