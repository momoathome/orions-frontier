<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { niceMax, PLAYERS_COLOR } from './chart.js';

export interface LinePoint {
  label: string;
  /** Null where nothing was measured: the line breaks and the area is marked. */
  value: number | null;
}

// One line over evenly spaced points. The pointer reads single values, the table has all of them.
const {
  points,
  labelHead,
  valueHead,
  gapLabel = 'No data',
} = defineProps<{
  points: readonly LinePoint[];
  labelHead: string;
  valueHead: string;
  gapLabel?: string;
}>();

const HEIGHT = 320;
const PLOT = { left: 36, right: 28, top: 12, bottom: 24 };
/** Up to here every point gets a dot; more would run into each other. */
const DOTS_UP_TO = 31;

const frame = useTemplateRef('frame');
const width = ref(600);
const observer = new ResizeObserver(([entry]) => {
  if (entry) width.value = entry.contentRect.width;
});
onMounted(() => {
  if (frame.value) observer.observe(frame.value);
});
onBeforeUnmount(() => {
  observer.disconnect();
});

const top = computed(() => niceMax(Math.max(0, ...points.map((point) => point.value ?? 0))));
const step = computed(
  () => (width.value - PLOT.left - PLOT.right) / Math.max(1, points.length - 1)
);
const yOf = (value: number) =>
  HEIGHT - PLOT.bottom - (value / top.value) * (HEIGHT - PLOT.top - PLOT.bottom);

const marks = computed(() =>
  points.map(({ label, value }, index) => ({
    label,
    value,
    x: PLOT.left + index * step.value,
    y: value === null ? null : yOf(value),
  }))
);
type Mark = (typeof marks.value)[number];
const isAlone = (index: number) =>
  (marks.value[index - 1]?.y ?? null) === null && (marks.value[index + 1]?.y ?? null) === null;

const path = computed(() => {
  let pen = 'M';
  return marks.value
    .map(({ x, y }) => {
      const part = y === null ? '' : `${pen}${x.toFixed(1)} ${y.toFixed(1)}`;
      pen = y === null ? 'M' : 'L';
      return part;
    })
    .join('');
});
const dots = computed(() =>
  marks.value.flatMap(({ label, x, y }, index) =>
    y !== null && (points.length <= DOTS_UP_TO || isAlone(index)) ? [{ label, x, y }] : []
  )
);
/** Only the start can be unmeasured, so one area is enough. */
const gap = computed(() => {
  const first = marks.value.findIndex((mark) => mark.y !== null);
  if (first === 0) return null;
  const end =
    first === -1 ? width.value - PLOT.right : (marks.value[first]?.x ?? 0) - step.value / 2;
  return { width: end - PLOT.left, middle: (PLOT.left + end) / 2 };
});
const grid = computed(() =>
  [0, 0.5, 1].map((share) => ({ value: top.value * share, y: yOf(top.value * share) }))
);
const ticks = computed(() => {
  // From the end, so that today always has its label.
  const every = Math.max(1, Math.ceil(64 / step.value));
  return marks.value.filter((_, index) => (points.length - 1 - index) % every === 0);
});

const hovered = ref<number | null>(null);
function follow(event: PointerEvent) {
  const index = Math.round((event.offsetX - PLOT.left) / step.value);
  hovered.value = Math.min(points.length - 1, Math.max(0, index));
}
const lastMark = computed(() => marks.value.at(-1) ?? null);
const reading = computed((): Mark | null =>
  hovered.value === null ? lastMark.value : (marks.value[hovered.value] ?? null)
);
const readingText = computed(() =>
  reading.value ? `${reading.value.label}: ${reading.value.value ?? gapLabel.toLowerCase()}` : ''
);
</script>

<template>
  <div>
    <p class="ui-num text-[13px] text-ui-soft">{{ readingText }}</p>
    <div ref="frame">
      <svg
        class="block w-full"
        :height="HEIGHT"
        role="img"
        :aria-label="`${valueHead} per ${labelHead.toLowerCase()}, all values in the table below`"
        @pointermove="follow"
        @pointerleave="hovered = null"
      >
        <g v-for="line in grid" :key="line.value">
          <line
            :x1="PLOT.left"
            :x2="width - PLOT.right"
            :y1="line.y"
            :y2="line.y"
            class="stroke-ui-line"
          />
          <text
            :x="PLOT.left - 8"
            :y="line.y + 4"
            text-anchor="end"
            class="fill-ui-muted text-[11px]"
          >
            {{ line.value }}
          </text>
        </g>
        <g v-if="gap">
          <rect
            :x="PLOT.left"
            :y="PLOT.top"
            :width="gap.width"
            :height="HEIGHT - PLOT.top - PLOT.bottom"
            class="fill-ui-line opacity-50"
          />
          <text
            v-if="gap.width > 90"
            :x="gap.middle"
            :y="HEIGHT / 2"
            text-anchor="middle"
            class="fill-ui-muted text-xs"
          >
            {{ gapLabel }}
          </text>
        </g>
        <text
          v-for="tick in ticks"
          :key="tick.label"
          :x="tick.x"
          :y="HEIGHT - 6"
          text-anchor="middle"
          class="fill-ui-muted text-[11px]"
        >
          {{ tick.label }}
        </text>
        <line
          v-if="hovered !== null && reading"
          :x1="reading.x"
          :x2="reading.x"
          :y1="PLOT.top"
          :y2="HEIGHT - PLOT.bottom"
          class="stroke-ui-muted"
        />
        <path :d="path" fill="none" :stroke="PLAYERS_COLOR" stroke-width="2" />
        <circle
          v-for="dot in dots"
          :key="dot.label"
          :cx="dot.x"
          :cy="dot.y"
          r="4"
          :fill="PLAYERS_COLOR"
          class="stroke-ui-card stroke-2"
        />
        <circle
          v-if="reading && reading.y !== null"
          :cx="reading.x"
          :cy="reading.y"
          r="5"
          :fill="PLAYERS_COLOR"
          class="stroke-ui-bright stroke-2"
        />
      </svg>
    </div>
    <details class="text-[13px]">
      <summary class="cursor-pointer text-ui-muted hover:text-ui-text">Show as table</summary>
      <div class="mt-2 max-h-60 overflow-y-auto">
        <table class="border-collapse text-left">
          <thead class="text-xs text-ui-muted">
            <tr>
              <th class="pr-8 font-normal" scope="col">{{ labelHead }}</th>
              <th class="text-right font-normal" scope="col">{{ valueHead }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="mark in marks" :key="mark.label" class="border-t border-ui-line">
              <th class="py-1 pr-8 font-normal" scope="row">{{ mark.label }}</th>
              <td class="ui-num py-1 text-right">{{ mark.value ?? gapLabel }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>
