<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '../auth/index.js';
import { AREAS, areaOf } from './areas.js';

const route = useRoute();
const auth = useAuthStore();
const activeArea = computed(() => areaOf(route.path));

const page = useTemplateRef('page');
watch(
  () => route.path,
  () => page.value?.scrollTo(0, 0)
);

/** A page starts fresh for another player, but not for another tab of the same one. */
const pageKey = (id: string | string[] | undefined) => String(id ?? '');
</script>

<template>
  <div class="flex h-screen w-full bg-ui-bg text-left text-sm text-ui-text">
    <aside class="flex w-48 shrink-0 flex-col gap-6 border-r border-ui-line bg-ui-panel p-4">
      <div>
        <p class="font-semibold text-ui-bright">Orion's Frontier</p>
        <p class="ui-label">Admin</p>
      </div>
      <nav class="flex flex-col gap-1" aria-label="Areas">
        <router-link
          v-for="area in AREAS"
          :key="area.path"
          :to="area.path"
          class="rounded-md border px-3 py-2 text-ui-soft transition hover:text-ui-bright"
          :class="
            area.path === activeArea
              ? 'border-[#2b8a99] bg-[#10333c] text-[#9ae8f2]'
              : 'border-transparent hover:border-ui-line-strong'
          "
          :aria-current="area.path === activeArea ? 'page' : undefined"
        >
          {{ area.label }}
        </router-link>
      </nav>
      <div class="mt-auto flex flex-col gap-2 border-t border-ui-line pt-4">
        <p class="truncate text-[13px] text-ui-muted">{{ auth.user?.username }}</p>
        <router-link to="/map" class="ui-btn px-3 text-[13px]">← Back to the game</router-link>
      </div>
    </aside>
    <main ref="page" class="min-w-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex max-w-[1400px] flex-col gap-4 p-6">
        <router-view v-slot="{ Component, route: shown }">
          <component :is="Component" :key="pageKey(shown.params['id'])" />
        </router-view>
      </div>
    </main>
  </div>
</template>
