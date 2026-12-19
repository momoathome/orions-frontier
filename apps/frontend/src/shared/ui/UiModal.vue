<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';

// `full` is for content that needs the whole screen, like the research graph; it brings no padding.
const { title, wide, xwide, full } = defineProps<{
  title: string;
  wide?: boolean;
  xwide?: boolean;
  full?: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const slots = defineSlots<{
  default(): unknown;
  /** Actions that stay visible while the content scrolls. */
  footer?(): unknown;
}>();
const sectionClass = computed(() => {
  if (full) return 'h-full overflow-hidden sm:h-[92vh] sm:max-w-[1440px] sm:rounded-xl';
  if (xwide) return 'max-h-[85vh] max-w-[900px] rounded-xl';
  return ['max-h-[85vh] rounded-xl', wide ? 'max-w-[720px]' : 'max-w-[520px]'];
});

const onKey = (event: KeyboardEvent) => {
  if (event.key === 'Escape') emit('close');
};
onMounted(() => {
  window.addEventListener('keydown', onKey);
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
});
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-[#02050b]/70 backdrop-blur-sm"
      :class="full ? 'sm:p-4' : 'p-4'"
      @click.self="emit('close')"
    >
      <section
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        class="flex w-full flex-col border border-ui-line-strong bg-ui-panel text-left text-sm text-ui-text shadow-2xl shadow-black/50"
        :class="sectionClass"
      >
        <header class="flex items-start justify-between gap-4 border-b border-ui-line px-5 py-4">
          <h2 class="text-xl font-semibold text-ui-bright">{{ title }}</h2>
          <button
            type="button"
            class="ui-btn ui-btn-icon"
            aria-label="Close"
            @click="emit('close')"
          >
            ✕
          </button>
        </header>
        <div class="min-h-0 flex-1" :class="full ? 'overflow-hidden' : 'overflow-y-auto px-5 py-4'">
          <slot />
        </div>
        <footer
          v-if="slots.footer"
          class="flex justify-end gap-2 border-t border-ui-line px-5 py-3"
        >
          <slot name="footer" />
        </footer>
      </section>
    </div>
  </Teleport>
</template>
