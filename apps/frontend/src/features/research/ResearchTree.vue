<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import {
  getResearchDefinition,
  RESEARCH_TIERS,
  requirementBlockers,
} from '@orions-frontier/game-config';
import {
  entriesOf,
  type ResearchKey,
  type ResearchLane,
  type ResearchTechnology,
} from '@orions-frontier/shared';
import { formatCountdown } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { useResearchStore } from './store.js';
import LockIcon from '../../shared/ui/LockIcon.vue';
import {
  bands,
  boxes,
  columnX,
  CONTENT_HEIGHT,
  CONTENT_WIDTH,
  dependents,
  LANES,
  NODE_WIDTH,
  prerequisiteLevels,
  prerequisites,
  revealedResources,
  TIERS,
  tierGate,
  unlocks,
  wireRouter,
  type NodeBox,
} from './research-layout';

const selected = defineModel<string | null>('selected', { required: true });
const research = useResearchStore();
const viewport = useTemplateRef<HTMLDivElement>('viewport');

/** `gated`: its tier is still closed; `locked`: a research before it is missing. */
type NodeState = 'gated' | 'locked' | 'available' | 'running' | 'maxed';

const tierOpen = computed(() =>
  Object.fromEntries(
    TIERS.map((tier) => {
      const { buildings, research: needs } = RESEARCH_TIERS[tier].requirements;
      const lab = (research.state.research?.highestLaboratory ?? 0) >= (buildings?.laboratory ?? 0);
      const done = entriesOf(needs ?? {}).every(
        ([key, level]) => (research.levels[key] ?? 0) >= level
      );
      return [tier, lab && done];
    })
  )
);

function techState(tech: ResearchTechnology): NodeState {
  if (tech.completesAt) return 'running';
  if (tech.level >= tech.definition.maxLevel) return 'maxed';
  if (tech.blockers.length === 0) return 'available';
  return tierOpen.value[tech.definition.tier] ? 'locked' : 'gated';
}

const laneColor = (lane: ResearchLane) =>
  LANES.find((entry) => entry.key === lane)?.color ?? '#5fd6e6';
// Lane colour mixed into the page background: opaque, so edges stay behind the nodes.
const tint = (color: string, percent: number) =>
  `color-mix(in srgb, ${color} ${percent}%, var(--color-ui-bg))`;
const FILL: Record<NodeState, number> = {
  gated: 5,
  locked: 7,
  available: 14,
  running: 20,
  maxed: 30,
};
const BORDER: Record<NodeState, number> = {
  gated: 22,
  locked: 32,
  available: 100,
  running: 100,
  maxed: 100,
};

const box = (id: string): NodeBox => boxes.get(id) ?? { x: 0, y: 0, width: 0, height: 0 };

// Focus: the hovered node, else the selected one. Everything outside its chain dims.
const hovered = ref<string | null>(null);
const focusId = computed(() => hovered.value ?? selected.value);
const focus = computed(() => {
  const id = focusId.value;
  if (!id) return null;
  const before = prerequisiteLevels(id);
  const host = [...unlocks].find(([, list]) => list.some((entry) => entry.leaf.id === id))?.[0];
  return new Set<string>([id, ...before.keys(), ...dependents(id), ...(host ? [host] : [])]);
});
const inFocus = (id: string) => !focus.value || focus.value.has(id);

/** For a selected node still out of reach: the missing research in the order to do it. */
const steps = computed(() => {
  const id = selected.value;
  if (!id) return new Map<string, number>();
  const next = research.state.research?.technologies.find(
    (tech) => tech.definition.key === id
  )?.next;
  const missing = [...prerequisiteLevels(id, next?.level)]
    .filter(([key, level]) => (research.levels[key] ?? 0) < level)
    .map(([key]) => key)
    .sort((a, b) => {
      const [ba, bb] = [box(a), box(b)];
      return ba.x - bb.x || ba.y - bb.y;
    });
  return new Map(missing.map((key, index) => [key, index + 1]));
});
const selectedName = computed(
  () =>
    research.state.research?.technologies.find((tech) => tech.definition.key === selected.value)
      ?.definition.name ??
    [...unlocks.values()].flat().find((entry) => entry.leaf.id === selected.value)?.leaf.name ??
    null
);

const queue = computed(() => research.state.research?.queue ?? []);
const nodes = computed(() =>
  (research.state.research?.technologies ?? []).map((tech) => {
    const state = techState(tech);
    const key = tech.definition.key;
    const queued = queue.value.findIndex((job) => job.key === key) + 1;
    const endsAt = tech.completesAt ? Date.parse(tech.completesAt) : null;
    const startedAt = tech.startedAt ? Date.parse(tech.startedAt) : endsAt;
    const { name, maxLevel } = tech.definition;
    const color = laneColor(tech.definition.lane);
    const reveals = revealedResources(key);
    return {
      id: key,
      tech,
      state,
      color,
      border: state === 'running' ? 'var(--color-ui-amber)' : tint(color, BORDER[state]),
      fill: tint(color, FILL[state]),
      inner: tint(color, state === 'gated' || state === 'locked' ? 22 : 45),
      glow: state === 'available' ? `0 0 14px ${tint(color, 45)}` : undefined,
      box: box(key),
      dim: !inFocus(key),
      // Outside the focus fades most; a closed tier stays a little dimmer than the rest.
      fade: !inFocus(key) ? 'opacity-30' : state === 'gated' ? 'opacity-80' : '',
      step: steps.value.get(key) ?? 0,
      // Researched levels in lane colour, queued ones in amber, the rest empty.
      pips: Array.from({ length: maxLevel }, (_, index) =>
        index < tech.level ? 'done' : index < tech.queuedLevel ? 'queued' : 'open'
      ),
      countdown: endsAt ? formatCountdown(endsAt, live.now) : null,
      progress:
        endsAt !== null && startedAt !== null && endsAt > startedAt
          ? Math.min(100, Math.max(0, ((live.now - startedAt) / (endsAt - startedAt)) * 100))
          : 0,
      /** Place of its first waiting level in the queue; 0 if none waits. */
      queued,
      badges: (unlocks.get(key) ?? []).map(({ leaf, level }) => ({
        leaf,
        level,
        // Building requirements count per station, so the tree only checks research.
        unlocked:
          requirementBlockers({ research: leaf.requirements.research }, research.levels, {})
            .length === 0,
        image: leaf.kind === 'ship' ? leaf.ship.image : leaf.upgrade.image,
      })),
      reveals,
      label: `${name}, level ${tech.level} of ${maxLevel}, ${state === 'maxed' ? 'max level' : state === 'gated' ? 'tier closed' : state}${queued > 0 ? `, number ${queued} in the queue` : ''}${reveals.map((resource) => `, reveals ${resource.name}`).join('')}`,
    };
  })
);

/** Straight segments with softly rounded corners. */
function wirePath(points: [number, number][]): string {
  const RADIUS = 6;
  return points
    .map(([x, y], index) => {
      if (index === 0) return `M${x},${y}`;
      const next = points[index + 1];
      const prev = points[index - 1];
      if (!next || !prev) return `L${x},${y}`;
      const r = Math.min(
        RADIUS,
        Math.hypot(x - prev[0], y - prev[1]) / 2,
        Math.hypot(next[0] - x, next[1] - y) / 2
      );
      const inX = x - Math.sign(x - prev[0]) * r;
      const inY = y - Math.sign(y - prev[1]) * r;
      const outX = x + Math.sign(next[0] - x) * r;
      const outY = y + Math.sign(next[1] - y) * r;
      return `L${inX},${inY} Q${x},${y} ${outX},${outY}`;
    })
    .join(' ');
}

const colorOf = (key: ResearchKey) => laneColor(getResearchDefinition(key)?.lane ?? 'sensors');

/**
 * Wires only for the focused node: what it needs, all the way back, in lane colour, and what it
 * opens next, dashed. With nothing in focus the tree shows no wires at all.
 */
const wires = computed(() => {
  const id = focusId.value;
  if (!id) return [];
  const route = wireRouter();
  const chain = new Set<string>([id, ...prerequisiteLevels(id).keys()]);
  const paths: { id: string; d: string; stroke: string; width: number; dashed: boolean }[] = [];
  for (const edge of prerequisites) {
    if (!chain.has(edge.to)) continue;
    const wire = route(edge.from, edge.to);
    if (!wire) continue;
    const color = colorOf(edge.from);
    const direct = edge.to === id;
    paths.push({
      id: `${edge.from}-${edge.to}`,
      d: wirePath(wire),
      stroke: direct ? color : tint(color, 70),
      width: direct ? 2.25 : 1.5,
      dashed: false,
    });
  }
  // A unit badge opens nothing, so only research gets the dashed wires.
  for (const edge of prerequisites.filter((entry) => entry.from === id)) {
    const wire = route(edge.from, edge.to);
    if (!wire) continue;
    paths.push({
      id: `${edge.from}-${edge.to}-next`,
      d: wirePath(wire),
      stroke: '#6f849c',
      width: 1.5,
      dashed: true,
    });
  }
  return paths;
});

// Pan and zoom: one CSS transform on the content, driven by pointer and wheel events.
const MIN_SCALE = 0.3;
const MAX_SCALE = 1.6;
const READABLE_SCALE = 0.8;
const view = reactive({ x: 0, y: 0, scale: 1 });
const pointers = new Map<number, { x: number; y: number }>();
let travelled = 0;
let pinchDistance = 0;

const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

function zoomAt(clientX: number, clientY: number, factor: number) {
  const rect = viewport.value?.getBoundingClientRect();
  if (!rect) return;
  const scale = clampScale(view.scale * factor);
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  view.x = px - ((px - view.x) * scale) / view.scale;
  view.y = py - ((py - view.y) * scale) / view.scale;
  view.scale = scale;
  moved = true;
}

function zoomCenter(factor: number) {
  const rect = viewport.value?.getBoundingClientRect();
  if (rect) zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
}

// clientWidth/Height: the window is still scaled by its opening animation when these first run.
function fit() {
  if (!viewport.value) return;
  const { clientWidth: width, clientHeight: height } = viewport.value;
  view.scale = clampScale(Math.min(width / CONTENT_WIDTH, height / CONTENT_HEIGHT, 1));
  view.x = (width - CONTENT_WIDTH * view.scale) / 2;
  view.y = Math.max(0, (height - CONTENT_HEIGHT * view.scale) / 2);
}

function centerOn(id: string) {
  const target = boxes.get(id);
  if (!viewport.value || !target) return;
  const { clientWidth: width, clientHeight: height } = viewport.value;
  view.scale = Math.max(view.scale, 0.8);
  view.x = width / 2 - (target.x + target.width / 2) * view.scale;
  view.y = height / 3 - (target.y + target.height / 2) * view.scale;
}

function onPointerDown(event: PointerEvent) {
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 1) travelled = 0;
}

function onPointerMove(event: PointerEvent) {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const next = { x: event.clientX, y: event.clientY };
  pointers.set(event.pointerId, next);
  if (pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    if (!a || !b) return;
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDistance > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, distance / pinchDistance);
    pinchDistance = distance;
    return;
  }
  moved = true;
  view.x += next.x - previous.x;
  view.y += next.y - previous.y;
  travelled += Math.abs(next.x - previous.x) + Math.abs(next.y - previous.y);
  // Capture only once it is a drag, so a plain click still reaches the node button.
  if (travelled > 4 && !viewport.value?.hasPointerCapture(event.pointerId)) {
    viewport.value?.setPointerCapture(event.pointerId);
  }
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId);
  pinchDistance = 0;
}

// A click on empty space clears the selection, and with it the focus.
function clearOnBackground(event: MouseEvent) {
  if (travelled > 4 || !(event.target instanceof Element) || event.target.closest('button')) return;
  selected.value = null;
}

// A drag that ends on a node is no click; keyboard clicks (detail 0) always select.
function select(id: string, event: MouseEvent) {
  if (event.detail > 0 && travelled > 4) return;
  selected.value = id;
}

/** Jumps to the requested node once, so asking for the same node again jumps again. */
function takeFocus(): boolean {
  const { focus } = research.state;
  research.state.focus = null;
  if (!focus || !boxes.has(focus)) return false;
  selected.value = focus;
  centerOn(focus);
  return true;
}
let moved = false;
function start() {
  fit();
  // Too small to read on a tablet: start at the first tier instead, the rest is a swipe away.
  if (view.scale < READABLE_SCALE) Object.assign(view, { x: 0, y: 0, scale: READABLE_SCALE });
}
onMounted(() => {
  if (!takeFocus()) start();
});
// A turned tablet or resized browser starts over, unless the player has moved the tree.
const resized = new ResizeObserver(() => {
  if (!moved && !selected.value) start();
});
onMounted(() => {
  if (viewport.value) resized.observe(viewport.value);
});
onBeforeUnmount(() => {
  resized.disconnect();
});
// Chips and requirement rows elsewhere jump to a node while the view is open.
watch(() => research.state.focus, takeFocus);
</script>

<template>
  <div
    ref="viewport"
    class="relative h-full min-h-0 cursor-grab touch-none overflow-hidden bg-ui-bg active:cursor-grabbing"
    aria-label="Research tree"
    role="group"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @click="clearOnBackground"
    @wheel.prevent="zoomAt($event.clientX, $event.clientY, Math.exp(-$event.deltaY * 0.0015))"
  >
    <div
      class="absolute left-0 top-0 origin-top-left"
      :style="{
        width: `${CONTENT_WIDTH}px`,
        height: `${CONTENT_HEIGHT}px`,
        transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
      }"
    >
      <!-- Lane bands in their colour and tier headings -->
      <div
        v-for="band in bands"
        :key="band.lane.key"
        class="absolute inset-x-0 border-t border-ui-line"
        :style="{
          top: `${band.top}px`,
          height: `${band.height}px`,
          background: tint(band.lane.color, 6),
          boxShadow: `inset 4px 0 0 ${band.lane.color}`,
        }"
      >
        <span
          class="absolute left-6 top-1.5 text-xs font-semibold uppercase tracking-[0.12em]"
          :style="{ color: band.lane.color }"
          >{{ band.lane.label }}</span
        >
      </div>
      <!-- A closed tier shows its lock once, in the heading, not on every node. -->
      <div
        v-for="tier in TIERS"
        :key="tier"
        class="absolute top-2.5 flex flex-col gap-0.5"
        :style="{ left: `${columnX(tier)}px`, width: `${NODE_WIDTH}px` }"
      >
        <span
          class="flex items-center gap-1.5 text-[13px] font-semibold"
          :class="tierOpen[tier] ? 'text-ui-bright' : 'text-ui-muted'"
        >
          <LockIcon v-if="!tierOpen[tier]" class="text-ui-amber" />
          Tier {{ tier }}
        </span>
        <span
          class="text-xs leading-snug"
          :class="tierOpen[tier] ? 'text-ui-dim' : 'text-ui-amber/80'"
          >{{ tierOpen[tier] ? '✓ ' : 'Needs ' }}{{ tierGate(tier) }}</span
        >
      </div>

      <svg
        class="pointer-events-none absolute inset-0"
        :width="CONTENT_WIDTH"
        :height="CONTENT_HEIGHT"
        aria-hidden="true"
      >
        <path
          v-for="wire in wires"
          :key="wire.id"
          :d="wire.d"
          fill="none"
          :stroke="wire.stroke"
          :stroke-width="wire.width"
          :stroke-dasharray="wire.dashed ? '4 4' : undefined"
          stroke-linejoin="round"
        />
      </svg>

      <template v-for="node in nodes" :key="node.id">
        <button
          type="button"
          class="absolute flex flex-col justify-center gap-1 rounded-md border px-3 text-left transition-[opacity,filter] duration-150 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-ui-cyan"
          :class="[
            node.state === 'gated' || node.state === 'locked' ? 'text-ui-muted' : 'text-ui-bright',
            selected === node.id ? 'ring-2 ring-ui-cyan' : '',
            node.state === 'running' ? 'shadow-[0_0_20px_rgba(242,189,85,0.35)]' : '',
            node.fade,
          ]"
          :style="{
            left: `${node.box.x}px`,
            top: `${node.box.y}px`,
            width: `${node.box.width}px`,
            height: `${node.box.height}px`,
            borderColor: node.border,
            background: node.fill,
            boxShadow: node.glow,
          }"
          :aria-label="node.label"
          :aria-pressed="selected === node.id"
          @click="select(node.id, $event)"
          @pointerenter="hovered = node.id"
          @pointerleave="hovered = null"
        >
          <!-- Capabilities get the inner frame of the mockup, stat research a single border. -->
          <span
            v-if="node.tech.definition.kind === 'capability'"
            class="pointer-events-none absolute inset-[3px] rounded border"
            :style="{ borderColor: node.inner }"
            aria-hidden="true"
          />
          <span
            v-if="node.state === 'running'"
            class="pointer-events-none absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-md"
            aria-hidden="true"
          >
            <span
              class="block h-full bg-ui-amber transition-[width] duration-1000 ease-linear"
              :style="{ width: `${node.progress}%` }"
            />
          </span>
          <span class="flex items-center gap-1.5 text-[13px] font-semibold">
            <span class="truncate">{{ node.tech.definition.name }}</span>
            <span
              v-if="node.state === 'maxed'"
              class="ml-auto text-xs"
              :style="{ color: node.color }"
              aria-hidden="true"
              >✓</span
            >
          </span>
          <span class="flex items-center justify-between gap-2 text-xs">
            <span class="flex gap-[3px]" aria-hidden="true">
              <span
                v-for="(pip, index) in node.pips"
                :key="index"
                class="h-1.5 w-3 rounded-sm"
                :class="{ 'bg-ui-amber': pip === 'queued', 'bg-ui-line': pip === 'open' }"
                :style="pip === 'done' ? { background: node.color } : undefined"
              />
            </span>
            <span v-if="node.countdown" class="ui-num text-ui-amber">{{ node.countdown }}</span>
            <span
              v-else-if="node.queued > 0"
              class="rounded border border-ui-amber/40 px-1.5 text-[11px] text-ui-amber"
              >queue {{ node.queued }}</span
            >
            <span
              v-else-if="node.state === 'available'"
              class="text-[11px]"
              :style="{ color: node.color }"
              >Ready</span
            >
          </span>
          <!-- Resources this research reveals, in the place of the unit badges -->
          <span
            v-if="node.reveals.length > 0"
            class="absolute -bottom-4 right-1.5 flex gap-1"
            aria-hidden="true"
          >
            <span
              v-for="resource in node.reveals"
              :key="resource.key"
              class="flex h-6 w-6 items-center justify-center rounded-full border bg-ui-panel"
              :style="{ borderColor: node.tech.level > 0 ? node.color : tint(node.color, 35) }"
              :title="resource.name"
            >
              <img
                :src="resource.image"
                alt=""
                class="h-4 w-4 object-contain"
                :class="node.tech.level > 0 ? '' : 'opacity-40 grayscale'"
              />
            </span>
          </span>
        </button>

        <!-- Step on the way to the selected research -->
        <span
          v-if="node.step > 0"
          class="pointer-events-none absolute flex h-5 w-5 items-center justify-center rounded-full bg-ui-amber text-[11px] font-bold text-ui-bg shadow"
          :style="{ left: `${node.box.x - 8}px`, top: `${node.box.y - 8}px` }"
          aria-hidden="true"
          >{{ node.step }}</span
        >

        <!-- Ships and defenses this research opens, hanging off its bottom edge -->
        <button
          v-for="(badge, index) in node.badges"
          :key="badge.leaf.id"
          type="button"
          class="absolute flex h-6 w-6 items-center justify-center rounded-full border bg-ui-panel transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-ui-cyan"
          :class="[
            selected === badge.leaf.id ? 'ring-2 ring-ui-cyan' : '',
            node.dim && !inFocus(badge.leaf.id) ? 'opacity-30' : '',
          ]"
          :style="{
            left: `${node.box.x + node.box.width - 30 - (node.badges.length - 1 - index) * 28}px`,
            top: `${node.box.y + node.box.height - 8}px`,
            borderColor: badge.unlocked ? node.color : tint(node.color, 35),
          }"
          :title="`${badge.leaf.name}${badge.level > 1 ? ` (level ${badge.level})` : ''}`"
          :aria-label="`${badge.leaf.name}, ${badge.leaf.kind === 'ship' ? 'spacecraft' : 'defense'}, ${badge.unlocked ? 'research done' : 'locked'}`"
          :aria-pressed="selected === badge.leaf.id"
          @click="select(badge.leaf.id, $event)"
          @pointerenter="hovered = badge.leaf.id"
          @pointerleave="hovered = null"
        >
          <img
            v-if="badge.image"
            :src="badge.image"
            alt=""
            class="h-4 w-4 object-contain"
            :class="badge.unlocked ? '' : 'opacity-40 grayscale'"
          />
          <span
            v-else
            class="text-[10px]"
            :class="badge.unlocked ? 'text-ui-soft' : 'text-ui-dim'"
            >{{ badge.leaf.kind === 'ship' ? '▲' : '◆' }}</span
          >
        </button>
      </template>
    </div>

    <p
      v-if="steps.size > 0 && selectedName"
      class="pointer-events-none absolute bottom-3 left-40 rounded-md border border-ui-amber/40 bg-ui-panel/90 px-3 py-1.5 text-xs text-ui-soft"
    >
      Path to <span class="text-ui-bright">{{ selectedName }}</span
      >:
      <span class="font-semibold text-ui-amber"
        >{{ steps.size }} {{ steps.size === 1 ? 'step' : 'steps' }}</span
      >
    </p>

    <div class="absolute bottom-3 left-3 flex gap-1" @pointerdown.stop>
      <button
        type="button"
        class="ui-btn ui-btn-icon bg-ui-panel"
        aria-label="Zoom in"
        @click="zoomCenter(1.25)"
      >
        +
      </button>
      <button
        type="button"
        class="ui-btn ui-btn-icon bg-ui-panel"
        aria-label="Zoom out"
        @click="zoomCenter(0.8)"
      >
        −
      </button>
      <button type="button" class="ui-btn h-9 bg-ui-panel px-3" @click="fit">Fit</button>
    </div>
    <p
      v-if="!research.state.research"
      class="absolute left-1/2 top-1/2 -translate-x-1/2 text-ui-muted"
      :class="research.state.error ? 'text-ui-red' : 'ui-late'"
    >
      {{ research.state.error ?? 'Loading research…' }}
    </p>
  </div>
</template>
