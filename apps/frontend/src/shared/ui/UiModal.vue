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

const {
  title,
  size = 'sm',
  back,
  dirty,
} = defineProps<{
  title: string;
  /** sm: one question or form; md: one list; lg: two areas; xl: planning and whole pages. */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** One height whatever the content, for tabs and lists, so the centered window never jumps. */
  steady?: boolean;
  /** No padding and no scrolling: the content lays out the whole body itself. */
  flush?: boolean;
  /** Names the view before this one and shows the button that leads there. */
  back?: string | null;
  /** Something is entered: a click beside the window no longer throws it away. */
  dirty?: boolean;
}>();
const emit = defineEmits<{ close: []; back: [] }>();
const slots = defineSlots<{
  default(): unknown;
  /** Lines below the title. */
  subtitle?(): unknown;
  /** Navigation that stays visible while the content scrolls. */
  nav?(): unknown;
  /** Actions and the figures behind them; they stay visible while the content scrolls. */
  footer?(): unknown;
}>();

const WIDTH = {
  sm: 'max-w-[560px]',
  md: 'max-w-[880px]',
  lg: 'max-w-[1200px]',
  xl: 'sm:max-w-[1600px]',
};
const STEADY_HEIGHT = { sm: 'h-[680px]', md: 'h-[720px]', lg: 'h-[800px]', xl: 'sm:h-[980px]' };
// On phones an xl window is the whole screen.
const phoneFull = computed(() => size === 'xl');

const dialog = shallowRef<HTMLDialogElement | null>(null);
// Opens as soon as the element is in the page, not in onMounted: the content's own onMounted runs
// earlier and measures or scrolls, which a closed dialog has no size for.
function openDialog(element: Element | ComponentPublicInstance | null) {
  dialog.value = element instanceof HTMLDialogElement ? element : null;
  if (!dialog.value || dialog.value.open) return;
  // The window below has darkened the page already.
  if (document.querySelector('dialog.ui-modal:modal')) dialog.value.dataset['stacked'] = '';
  dialog.value.showModal();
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
  if (!pressedBackdrop) return;
  if (!dirty) {
    emit('close');
    return;
  }
  // Shows that the click was noticed and the window stays on purpose.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dialog.value?.firstElementChild?.animate(
      { transform: ['none', 'scale(1.008)', 'none'] },
      { duration: 180, easing: 'ease-out' }
    );
  }
};
</script>

<template>
  <Teleport to="body">
    <!-- The dialog spans the screen as its own backdrop, so both fade as one. -->
    <dialog
      :ref="openDialog"
      :aria-label="title"
      class="ui-modal fixed inset-0 z-50 h-dvh max-h-none w-screen max-w-none items-center justify-center bg-[#02050b]/70 backdrop-blur-sm open:flex data-stacked:bg-[#02050b]/60 data-stacked:backdrop-blur-none sm:p-6"
      :class="{ 'p-4': !phoneFull }"
      @cancel.self.prevent="emit('close')"
      @close.self="emit('close')"
      @pointerdown="onPointerDown"
      @click.self="onBackdropClick"
    >
      <!-- Takes the first focus, so Enter does not press the close button by accident. -->
      <section
        tabindex="-1"
        autofocus
        class="ui-modal-window flex max-h-full w-full outline-none flex-col border border-ui-line-strong bg-ui-panel text-left text-sm text-ui-text shadow-2xl shadow-black/50"
        :class="[
          WIDTH[size],
          steady && STEADY_HEIGHT[size],
          phoneFull ? 'max-sm:h-full sm:rounded-xl' : 'rounded-xl',
        ]"
      >
        <header
          class="flex shrink-0 items-start justify-between gap-4 border-b border-ui-line px-5 py-4 low:py-2.5"
        >
          <button
            v-if="back"
            type="button"
            class="ui-btn h-9 px-3"
            :aria-label="`Back to ${back}`"
            @click="emit('back')"
          >
            ←<span class="max-sm:hidden">{{ back }}</span>
          </button>
          <div class="flex min-h-9 min-w-0 flex-1 flex-col justify-center">
            <h2 class="text-xl font-semibold text-ui-bright wrap-anywhere">{{ title }}</h2>
            <slot name="subtitle" />
          </div>
          <button
            type="button"
            class="ui-btn ui-btn-icon"
            aria-label="Close"
            @click="emit('close')"
          >
            ✕
          </button>
        </header>
        <div v-if="slots.nav" class="shrink-0 border-b border-ui-line px-5 pb-3">
          <slot name="nav" />
        </div>
        <div
          class="min-h-0 flex-1"
          :class="flush ? 'flex flex-col overflow-hidden' : 'overflow-y-auto px-5 py-4'"
        >
          <slot />
        </div>
        <footer
          v-if="slots.footer"
          class="flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-3 border-t border-ui-line px-5 py-3 low:py-2"
        >
          <slot name="footer" />
        </footer>
      </section>
    </dialog>
  </Teleport>
</template>
