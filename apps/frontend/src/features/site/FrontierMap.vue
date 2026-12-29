<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { FrontierCopy } from './landing-copy.js';
import { createStarMap, type MapMedal, type MapTarget, type StarMap } from './star-map.js';
import { createStarMapPainter, type Highlight } from './star-map-draw.js';

/** A small map to try out what comes after the first station; three cards drive it as well. */
const { copy, paused } = defineProps<{ copy: FrontierCopy; paused: boolean }>();
const emit = defineEmits<{ medal: [medal: MapMedal] }>();
defineSlots<{ medal(): unknown }>();

const box = useTemplateRef<HTMLElement>('box');
const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const actions = useTemplateRef<HTMLButtonElement[]>('actions');

let map: StarMap | undefined;
let draw: ((highlight: Highlight) => void) | undefined;
const highlight: Highlight = { target: null, action: null };

const read = (source: StarMap) => ({
  size: { width: source.width, height: source.height },
  targets: source.targets(),
  tally: source.tally(),
  canExpand: source.canExpand(),
  slotFree: source.freeSlots().length > 0,
  canAlly: source.canAlly(),
  warp: source.warp,
});
/** Null in the prerendered page, which may not carry style attributes. */
const view = shallowRef<ReturnType<typeof read> | null>(null);
const message = ref(copyMessage('start', ''));
function copyMessage(key: keyof FrontierCopy['map']['messages'], name: string) {
  return { key, name };
}

const targetLabel = ({ kind, name }: MapTarget) =>
  ({
    sector: copy.map.exploreSector(name),
    slot: copy.map.found,
    neighbor: copy.map.allyWith(name),
  })[kind];
const place = ({ x, y, kind }: MapTarget, { width, height }: { width: number; height: number }) => {
  const size = kind === 'sector' ? 200 : 74;
  return {
    left: `${(x / width) * 100}%`,
    top: `${(y / height) * 100}%`,
    width: `${(size / width) * 100}%`,
    height: `${(size / height) * 100}%`,
  };
};

const cards = computed(() => {
  const now = view.value;
  const { map: words } = copy;
  return [
    {
      ...copy.expand,
      key: 'expand' as const,
      image: '/assets/spacecrafts/settler.webp',
      button:
        now?.canExpand === false ? words.settled : now?.slotFree ? words.found : words.explore,
      disabled: now?.canExpand === false,
      pressed: undefined,
    },
    {
      ...copy.ally,
      key: 'ally' as const,
      image: '/assets/spacecrafts/sentinel.webp',
      button: now?.canAlly === false ? words.allied : words.ally,
      disabled: now?.canAlly === false,
      pressed: undefined,
    },
    {
      ...copy.research,
      key: 'research' as const,
      image: '/assets/buildings/laboratory.webp',
      button: now?.warp ? words.warpOn : words.warpOff,
      disabled: false,
      pressed: now?.warp ?? false,
    },
  ];
});

/** Runs what the visitor ordered; while motion is off the map jumps to the result. */
function run(order: (current: StarMap) => void) {
  if (!map) return;
  // The clicked target disappears; the keyboard goes on at the first button below the map.
  const focused = document.activeElement;
  const onTarget = focused instanceof HTMLElement && focused.dataset['target'] !== undefined;
  order(map);
  if (onTarget) actions.value?.[0]?.focus({ preventScroll: true });
  if (!paused) return;
  map.finish();
  draw?.(highlight);
}
function act(key: NonNullable<Highlight['action']>) {
  const rect = box.value?.getBoundingClientRect();
  if (rect && (rect.bottom < 140 || rect.top < -rect.height * 0.55)) {
    box.value?.scrollIntoView({ block: 'center', behavior: paused ? 'auto' : 'smooth' });
  }
  run((current) => {
    if (key === 'expand') current.expand();
    else if (key === 'ally') current.ally();
    else current.toggleWarp();
  });
}
function light(change: Partial<Highlight>) {
  Object.assign(highlight, change);
  if (paused) draw?.(highlight);
}

let stop: (() => void) | undefined;
onMounted(() => {
  const element = canvas.value;
  const frameBox = box.value;
  if (!element || !frameBox) return;
  const current = createStarMap(matchMedia('(max-width: 767px)').matches, {
    onChange: () => (view.value = read(current)),
    onMessage: (key, name) => (message.value = copyMessage(key, name)),
    onMedal: (medal) => {
      emit('medal', medal);
    },
  });
  map = current;
  view.value = read(current);
  const paint = createStarMapPainter(element, current, () => {
    if (paused) paint(highlight);
  });
  draw = paint;

  const resize = new ResizeObserver(() => {
    const density = Math.min(devicePixelRatio, 2);
    element.width = element.clientWidth * density;
    element.height = element.clientHeight * density;
    paint(highlight);
  });
  resize.observe(element);

  let visible = false;
  let introduced = false;
  let introduction: number | undefined;
  const visibility = new IntersectionObserver(
    (entries) => {
      const latest = entries.at(-1);
      visible = latest?.isIntersecting ?? false;
      if (introduced || paused || !latest || latest.intersectionRatio < 0.5) return;
      introduced = true;
      introduction = window.setTimeout(current.introduce, 900);
    },
    { threshold: [0, 0.55] }
  );
  visibility.observe(frameBox);

  let last = performance.now();
  let frame = requestAnimationFrame(function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1_000);
    last = now;
    if (visible && !paused) {
      current.step(dt);
      paint(highlight);
    }
    frame = requestAnimationFrame(loop);
  });
  stop = () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(introduction);
    resize.disconnect();
    visibility.disconnect();
  };
});
onBeforeUnmount(() => stop?.());
// Pausing in the middle of a flight leaves nothing half done.
watch(
  () => paused,
  (now) => {
    if (!now || !map) return;
    map.finish();
    draw?.(highlight);
  }
);
</script>

<template>
  <div>
    <div
      ref="box"
      role="group"
      :aria-label="copy.map.label"
      class="frame relative mt-9 aspect-[3/4] touch-manipulation rounded-2xl border border-ui-line-strong bg-[#070b14] shadow-[0_30px_60px_rgba(0,0,0,0.45)] md:aspect-[2/1]"
      :style="view ? { aspectRatio: `${view.size.width} / ${view.size.height}` } : undefined"
    >
      <canvas ref="canvas" class="absolute inset-0 size-full rounded-[15px]" aria-hidden="true" />
      <template v-if="view">
        <button
          v-for="target in view.targets"
          :key="target.key"
          type="button"
          :data-target="target.key"
          class="group absolute flex -translate-1/2 cursor-pointer items-center justify-center rounded-xl"
          :class="target.kind === 'sector' ? 'z-1' : 'z-2 min-h-13 min-w-13 rounded-full'"
          :style="place(target, view.size)"
          :aria-label="targetLabel(target)"
          @click="run((current) => current.choose(target))"
          @pointerenter="light({ target: target.key })"
          @pointerleave="light({ target: null })"
          @focus="light({ target: target.key })"
          @blur="light({ target: null })"
        >
          <span
            class="pointer-events-none rounded-md bg-ui-bg/90 px-2.5 py-1 text-[13px] font-medium whitespace-nowrap text-ui-bright opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
            :class="{ 'absolute bottom-full': target.kind !== 'sector' }"
          >
            {{ target.kind === 'sector' ? copy.map.explore : targetLabel(target) }}
          </span>
        </button>
      </template>

      <dl
        class="pointer-events-none absolute inset-x-2.5 top-2.5 z-3 flex justify-between gap-4.5 rounded-lg bg-ui-bg/80 px-3.5 py-2 text-[13px] text-ui-soft lg:left-auto lg:right-4"
      >
        <div
          v-for="[name, count] in [
            [copy.map.sectors, view?.tally.sectors ?? 3],
            [copy.map.colonies, view?.tally.colonies ?? 0],
            [copy.map.allies, view?.tally.allies ?? 0],
          ]"
          :key="name"
          class="flex flex-row-reverse items-baseline gap-1.5"
        >
          <dt>{{ name }}</dt>
          <dd class="ui-num text-[15px] font-semibold text-ui-bright">{{ count }}</dd>
        </div>
      </dl>
      <!-- Below the map on small screens, where it would hide stations. -->
      <p
        class="pointer-events-none absolute inset-x-0 top-full z-3 px-1 py-3 text-[15px] text-ui-bright lg:inset-x-auto lg:top-auto lg:bottom-4 lg:left-4 lg:max-w-[26rem] lg:rounded-lg lg:bg-ui-bg/85 lg:px-3.5 lg:py-2.5"
        aria-live="polite"
      >
        {{ copy.map.messages[message.key](message.name) }}
      </p>
      <div
        class="new-medal-place absolute inset-x-0 top-[calc(100%+72px)] z-4 lg:top-auto lg:right-4 lg:bottom-4 lg:left-auto"
      >
        <slot name="medal" />
      </div>
    </div>

    <div class="grid gap-4 md:grid-cols-3 lg:mt-4">
      <article
        v-for="card in cards"
        :key="card.key"
        class="does group flex flex-col overflow-hidden rounded-xl border border-ui-line bg-ui-card"
        :class="card.key"
        @pointerenter="light({ action: card.key })"
        @pointerleave="light({ action: null })"
        @focusin="light({ action: card.key })"
        @focusout="light({ action: null })"
      >
        <div class="relative aspect-video overflow-hidden">
          <img
            :src="card.image"
            :alt="card.alt"
            loading="lazy"
            class="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none"
          />
          <div
            class="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-ui-card to-transparent"
          ></div>
        </div>
        <div class="flex flex-1 flex-col gap-3 p-5 pt-2">
          <h3 class="text-lg font-medium text-ui-bright">{{ card.title }}</h3>
          <p class="text-[15px] text-ui-soft">{{ card.text }}</p>
          <p class="ui-num mt-auto text-[13px] text-ui-muted">{{ card.fact }}</p>
          <button
            ref="actions"
            type="button"
            class="ui-btn mt-1 h-11"
            :disabled="card.disabled"
            :aria-pressed="card.pressed"
            @click="act(card.key)"
          >
            {{ card.button }}
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
/* Room for the message, and for a new medal once there is one. */
@media (width < 64rem) {
  .frame {
    margin-bottom: 76px;
    transition: margin-bottom 300ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .frame:has(.new-medal-place button) {
    margin-bottom: 164px;
  }
}
.expand {
  --does: var(--color-ui-cyan);
}
.ally {
  --does: #c4b5fd;
}
.research {
  --does: var(--color-ui-amber);
}
.does {
  transition:
    border-color 250ms,
    box-shadow 250ms;
}
.does:is(:hover, :focus-within) {
  border-color: var(--does);
  box-shadow: 0 0 30px color-mix(in srgb, var(--does) 14%, transparent);
}
.does button {
  border-color: var(--does);
  color: var(--color-ui-bright);
}
.does button:hover:enabled {
  background: color-mix(in srgb, var(--does) 16%, transparent);
}
.does button[aria-pressed='true'] {
  background: var(--does);
  color: var(--color-ui-bg);
}
@media (prefers-reduced-motion: reduce) {
  .frame {
    transition: none;
  }
}
</style>
