<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onUnmounted,
  shallowRef,
  type ComponentPublicInstance,
} from 'vue';

// The one window every feature uses. A native modal dialog: the browser keeps the focus inside,
// gives it back on close, blocks the page behind and closes only the topmost window on Escape.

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

const dialog = shallowRef<HTMLDialogElement | null>(null);
// Opens as soon as the element is in the page, not in onMounted: the content's own onMounted runs
// earlier and measures or scrolls, which a closed dialog has no size for.
function openDialog(element: Element | ComponentPublicInstance | null) {
  dialog.value = element instanceof HTMLDialogElement ? element : null;
  if (dialog.value && !dialog.value.open) dialog.value.showModal();
}
let leaving: HTMLDialogElement | null = null;
let scrolled: { element: Element; top: number }[] = [];

// Callers just drop the window (v-if), so it fades out by itself: its element returns to the page
// for a moment, inert, while everything behind it is usable again at once.
onBeforeUnmount(() => {
  leaving = dialog.value;
  if (!leaving) return;
  scrolled = [...leaving.querySelectorAll('*')]
    .filter((element) => element.scrollTop > 0)
    .map((element) => ({ element, top: element.scrollTop }));
  leaving.close();
});
onUnmounted(() => {
  const ghost = leaving;
  if (!ghost) return;
  ghost.inert = true;
  ghost.ariaHidden = 'true';
  ghost.classList.add('ui-modal-leaving');
  ghost.setAttribute('open', '');
  document.body.append(ghost);
  for (const { element, top } of scrolled) element.scrollTop = top;
  const remove = () => {
    ghost.remove();
  };
  ghost.addEventListener('animationend', (event) => {
    if (event.target === ghost) remove();
  });
  // In case the animation never runs, as in a hidden tab.
  setTimeout(remove, 500);
});

// Only a click that starts and ends on the backdrop closes; selecting text may end out there.
let pressedBackdrop = false;
const onPointerDown = (event: PointerEvent) => {
  // With a dropdown open, the click beside it only closes the dropdown.
  const dropdownOpen =
    CSS.supports('selector(:open)') && dialog.value?.querySelector('select:open') != null;
  pressedBackdrop = event.target === dialog.value && !dropdownOpen;
};
const onBackdropClick = () => {
  if (pressedBackdrop) emit('close');
};
</script>

<template>
  <Teleport to="body">
    <!-- The dialog spans the screen as its own backdrop, so both fade as one. -->
    <dialog
      :ref="openDialog"
      :aria-label="title"
      class="ui-modal fixed inset-0 z-50 h-dvh max-h-none w-screen max-w-none items-center justify-center bg-[#02050b]/70 backdrop-blur-sm open:flex"
      :class="full ? 'sm:p-4' : 'p-4'"
      @cancel.self.prevent="emit('close')"
      @close.self="emit('close')"
      @pointerdown="onPointerDown"
      @click.self="onBackdropClick"
    >
      <!-- Takes the first focus, so Enter does not press the close button by accident. -->
      <section
        tabindex="-1"
        autofocus
        class="ui-modal-window flex outline-none w-full flex-col border border-ui-line-strong bg-ui-panel text-left text-sm text-ui-text shadow-2xl shadow-black/50"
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
    </dialog>
  </Teleport>
</template>
