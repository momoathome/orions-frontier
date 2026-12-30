<script setup lang="ts">
import { ref, watch } from 'vue';
import { canAllianceAction } from '@orions-frontier/game-config';
import type { AlliancePost, AllianceRole } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { useAuthStore } from '../auth/index.js';

const { allianceId, role } = defineProps<{ allianceId: string; role: AllianceRole }>();
/** The unsent text; the window around it asks whether there is one. */
const body = defineModel<string>('draft', { required: true });
const auth = useAuthStore();
const posts = ref<AlliancePost[]>([]);
const circular = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);

async function run(call: () => Promise<AlliancePost[]>) {
  busy.value = true;
  error.value = null;
  try {
    posts.value = await call();
  } catch (e) {
    error.value = apiErrorMessage(e, 'Board could not be loaded');
  } finally {
    busy.value = false;
  }
}

watch(
  () => allianceId,
  (id) => run(() => apiClient.get<AlliancePost[]>(`/alliances/${id}/posts`)),
  { immediate: true }
);

async function send() {
  await run(() =>
    apiClient.post<AlliancePost[]>(`/alliances/${allianceId}/posts`, {
      body: body.value,
      circular: circular.value,
    })
  );
  if (!error.value) {
    body.value = '';
    circular.value = false;
  }
}
const remove = (postId: string) =>
  run(() => apiClient.delete<AlliancePost[]>(`/alliances/${allianceId}/posts/${postId}`));
const canDelete = (post: AlliancePost) =>
  post.userId === auth.user?.id || canAllianceAction(role, 'moderate_posts');
const formatTime = (iso: string) => new Date(iso).toLocaleString();
</script>

<template>
  <section class="ui-card">
    <h4 class="ui-label">Board</h4>
    <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
    <form class="flex flex-col gap-2" @submit.prevent="send">
      <textarea
        v-model="body"
        class="ui-input h-20 py-2"
        aria-label="New post"
        placeholder="Write to your alliance"
        maxlength="2000"
      />
      <div class="flex items-center justify-between gap-2">
        <label v-if="canAllianceAction(role, 'circular')" class="flex items-center gap-2 text-xs">
          <input v-model="circular" type="checkbox" />
          Circular to every logbook (once an hour)
        </label>
        <span v-else />
        <button type="submit" class="ui-btn h-8 px-3 text-xs" :disabled="busy || !body.trim()">
          Post
        </button>
      </div>
    </form>
    <p v-if="posts.length === 0" class="text-ui-muted">No posts yet.</p>
    <article v-for="post in posts" :key="post.id" class="border-t border-ui-line pt-2">
      <header class="flex items-baseline justify-between gap-2 text-xs text-ui-muted">
        <span>
          <span class="text-ui-text">{{ post.username }}</span>
          <span v-if="post.circular" class="text-violet-300"> · circular</span>
          · {{ formatTime(post.createdAt) }}
        </span>
        <button
          v-if="canDelete(post)"
          type="button"
          class="ui-btn h-6 px-2 text-xs"
          :disabled="busy"
          @click="remove(post.id)"
        >
          Delete
        </button>
      </header>
      <p class="whitespace-pre-line text-ui-soft">{{ post.body }}</p>
    </article>
  </section>
</template>
