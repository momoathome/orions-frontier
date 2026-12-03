<script setup lang="ts">
import { resourceKeys, type ResourceKey } from '@orions-frontier/shared';
import { onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import { resourceColor, resourceName } from '../../shared/lib/resources';

const model = defineModel<ResourceKey | ''>({ required: true });

const open = ref(false);
const root = useTemplateRef('root');

function pick(key: ResourceKey) {
  open.value = false;
  model.value = key;
}

// Closes on a click anywhere else or on Escape, like a native select.
const onPointerDown = (event: PointerEvent) => {
  if (!(event.target instanceof Node && root.value?.contains(event.target))) open.value = false;
};
const onKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') open.value = false;
};
watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
  } else {
    document.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('keydown', onKeyDown);
  }
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown);
  document.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div ref="root" class="relative" @click.stop>
    <button
      type="button"
      class="ui-btn h-8 gap-2 bg-ui-panel/85 px-3 text-xs backdrop-blur-sm"
      :class="open || model ? 'ui-tab-active' : ''"
      aria-haspopup="listbox"
      :aria-expanded="open"
      aria-label="Find a resource in scanner range"
      @click="open = !open"
    >
      <span
        v-if="model"
        class="size-2 rounded-full"
        :style="{
          backgroundColor: resourceColor(model),
          boxShadow: `0 0 6px ${resourceColor(model)}`,
        }"
      />
      <svg
        v-else
        class="size-3.5"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <circle cx="7" cy="7" r="4.5" />
        <path d="m10.5 10.5 3 3" />
      </svg>
      {{ model ? resourceName(model) : 'Find resource' }}
      <svg
        class="size-3 transition-transform"
        :class="open ? 'rotate-180' : ''"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m4 6 4 4 4-4" />
      </svg>
    </button>
    <div
      v-if="open"
      class="absolute left-0 top-full z-20 mt-1.5 w-[150px] cursor-default rounded-lg border border-ui-line-strong bg-ui-panel/95 p-1 text-left shadow-xl shadow-black/50 backdrop-blur-sm"
    >
      <p class="ui-label px-2.5 pb-1 pt-1.5 text-[10px]">In scanner range</p>
      <ul role="listbox" aria-label="Resource">
        <li v-for="key in resourceKeys" :key="key" role="option" :aria-selected="key === model">
          <button
            type="button"
            class="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-xs transition"
            :class="
              key === model
                ? 'bg-[#10333c] text-[#9ae8f2]'
                : 'text-ui-soft hover:bg-ui-card hover:text-ui-bright'
            "
            @click="pick(key)"
          >
            <span
              class="size-2 shrink-0 rounded-full"
              :style="{
                backgroundColor: resourceColor(key),
                boxShadow: `0 0 6px ${resourceColor(key)}`,
              }"
            />
            <span class="flex-1 truncate text-left">{{ resourceName(key) }}</span>
            <svg
              v-if="key === model"
              class="size-3.5"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>
