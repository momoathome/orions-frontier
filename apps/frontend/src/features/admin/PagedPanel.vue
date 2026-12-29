<script setup lang="ts" generic="T extends { total: number }">
import { computed } from 'vue';
import { formatCount } from './format.js';
import type { Loader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import PagerBar from './PagerBar.vue';

// One page of a list with its total: loading, error, empty, a page that is gone, and the pager.
const { loader, page, pageSize, nouns, emptyText } = defineProps<{
  loader: Loader<T>;
  /** From 1. */
  page: number;
  pageSize: number;
  /** One and many, e.g. "flight" and "flights". */
  nouns: readonly [string, string];
  emptyText: string;
  missing?: string;
}>();
const emit = defineEmits<{ page: [page: number] }>();
defineSlots<{ default(props: { data: T }): unknown }>();

/** The largest offset the server takes. */
const MAX_OFFSET = 10_000;
const endPage = computed(() => Math.floor(MAX_OFFSET / pageSize) + 1);
const total = computed(() => loader.state.data?.total ?? 0);
const lastPage = computed(() => Math.ceil(total.value / pageSize));
const count = computed(() => `${formatCount(total.value)} ${nouns[total.value === 1 ? 0 : 1]}`);
const range = computed(() => {
  const start = (page - 1) * pageSize;
  return total.value <= pageSize
    ? count.value
    : `${formatCount(start + 1)}–${formatCount(Math.min(start + pageSize, total.value))} of ${count.value}`;
});
</script>

<template>
  <div v-if="page > endPage" class="ui-card items-start text-ui-muted">
    <p>The lists end after page {{ endPage }}.</p>
    <button type="button" class="ui-btn" @click="emit('page', endPage)">
      Go to page {{ endPage }}
    </button>
  </div>
  <LoadPanel v-else v-slot="{ data }" :loader="loader" :missing="missing">
    <p v-if="total === 0" class="ui-card text-ui-muted">{{ emptyText }}</p>
    <div v-else-if="page > lastPage" class="ui-card items-start text-ui-muted">
      <p>This list has only {{ count }}, so there is no page {{ page }}.</p>
      <button type="button" class="ui-btn" @click="emit('page', lastPage)">
        Go to the last page
      </button>
    </div>
    <div v-else class="flex flex-col gap-3">
      <div class="overflow-x-auto rounded-lg border border-ui-line bg-ui-card px-3.5 py-2">
        <slot :data="data" />
      </div>
      <div class="flex items-center justify-between">
        <p class="text-[13px] text-ui-muted">{{ range }}.</p>
        <PagerBar
          :page="page"
          :has-next="page < lastPage"
          :busy="loader.state.loading"
          @change="(next) => emit('page', next)"
        />
      </div>
    </div>
  </LoadPanel>
</template>
