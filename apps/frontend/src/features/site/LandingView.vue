<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  useTemplateRef,
  type Directive,
} from 'vue';
import { calculateBuildingUpgradeCost } from '@orions-frontier/game-config';
import CostList from '../../shared/ui/CostList.vue';
import { formatCountdown } from '../../shared/lib/format';
import { sitePage, type SiteLang } from '../../shared/lib/site-pages.js';
import { Wordmark } from '../auth/index.js';
import { siteLabels } from './labels.js';
import FrontierMap from './FrontierMap.vue';
import { landingCopy } from './landing-copy.js';
import { startMinerFleet, type FleetResource } from './miner-fleet.js';
import SiteFooter from './SiteFooter.vue';
import SiteHeader from './SiteHeader.vue';
import type { MapMedal } from './star-map.js';

const { lang } = defineProps<{ lang: SiteLang }>();
const copy = computed(() => landingCopy[lang]);
const label = computed(() => siteLabels[lang]);

// Far down the page and heavy, so it stays out of the bundle every page starts with.
const AchievementShowcase = defineAsyncComponent(() =>
  import('../achievements/index.js').then((m) => m.AchievementShowcase)
);

// The preview is a static scene; only its countdowns run, looping so it never shows 0:00.
const elapsed = ref(0);
/** Stops everything that moves on its own; visitors who want less motion start with it. */
const paused = ref(false);
let timer: number | undefined;
/**
 * False in the prerendered page and until it is alive. Its CSP drops style attributes, so bars get
 * their width only then; the warehouse ones grow from empty.
 */
const live = ref(false);
const scene = useTemplateRef<HTMLCanvasElement>('scene');
let stopFleet: (() => void) | undefined;
onMounted(() => {
  paused.value = matchMedia('(prefers-reduced-motion: reduce)').matches;
  timer = window.setInterval(() => {
    if (!paused.value) elapsed.value++;
  }, 1_000);
  if (scene.value) {
    stopFleet = startMinerFleet(scene.value, {
      paused: () => paused.value,
      onDelivery: (resource) => {
        delivered[resource] += 100;
        lastDelivery.value = { resource, count: lastDelivery.value.count + 1 };
      },
      onShips: (count) => (molesOut.value = count),
    });
  }
  requestAnimationFrame(() => (live.value = true));
});

// Sections fade up once when they scroll into view; the value is a stagger delay in ms.
let observer: IntersectionObserver | undefined;
const revealObserver = () =>
  (observer ??= new IntersectionObserver(
    (entries, self) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('revealed');
        self.unobserve(entry.target);
      }
    },
    { threshold: 0.15 }
  ));
const vReveal: Directive<HTMLElement, number | undefined> = {
  mounted(el, { value }) {
    // Prerendered and already on screen: hiding it now would only make it flicker.
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.classList.add('reveal');
    if (value) el.style.transitionDelay = `${value}ms`;
    revealObserver().observe(el);
  },
};

onBeforeUnmount(() => {
  window.clearInterval(timer);
  stopFleet?.();
  observer?.disconnect();
});

// Every Mole that lands in the scene above fills the warehouse of the preview.
const delivered = reactive<Record<FleetResource, number>>({ carbon: 0, titanium: 0 });
const lastDelivery = ref<{ resource: FleetResource; count: number }>({
  resource: 'titanium',
  count: 0,
});
const molesOut = ref(3);
const left = (span: number) => span - (elapsed.value % span);
const countdown = (span: number) => formatCountdown(left(span) * 1_000, 0);
const width = (percent: number) => (live.value ? { width: `${percent}%` } : undefined);
const progress = (span: number, total: number) => width((1 - left(span) / total) * 100);

const stock = [
  { key: 'carbon', name: 'Carbon', amount: 1_284, rate: 412 },
  { key: 'titanium', name: 'Titanium', amount: 642, rate: 208 },
] as const;
const capacity = 5_000;
const stored = (res: (typeof stock)[number]) => Math.min(capacity, res.amount + delivered[res.key]);
const coreLevel3Cost = calculateBuildingUpgradeCost('core', 3);

const steps = computed(() => [
  { ...copy.value.loop.mine, key: 'mine', image: '/assets/spacecrafts/mole.webp' },
  {
    ...copy.value.loop.build,
    key: 'build',
    image: '/assets/buildings/core.webp',
    costs: coreLevel3Cost,
  },
  { ...copy.value.loop.raid, key: 'raid', image: '/assets/spacecrafts/javelin.webp' },
  { ...copy.value.loop.salvage, key: 'salvage', image: '/assets/spacecrafts/collector.webp' },
]);

// Medals the visitor earns on the star map, set off in the section below it.
const earned = ref<MapMedal[]>([]);
function earn(medal: MapMedal) {
  if (!earned.value.includes(medal)) earned.value.push(medal);
}
const toMap = () =>
  document
    .getElementById('frontier')
    ?.scrollIntoView({ behavior: paused.value ? 'auto' : 'smooth' });

// A day at a station whose warehouse is full after 9.1 h, like the preview card above.
const HOURS_TO_FULL = 9.1;
// Share left in the warehouse after a check-in spends the rest on builds.
const AFTER_CHECK_IN = 0.1;
const checkInHours = ref(3);
const decimal = (value: number) => value.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');
const intervalLabel = computed(() =>
  checkInHours.value < 1 ? `${checkInHours.value * 60} min` : `${decimal(checkInHours.value)} h`
);
// Sawtooth of warehouse fill over 24 h in a 480×160 chart; full stretches are cargo lost.
const day = computed(() => {
  const x = (hour: number) => (hour / 24) * 480;
  const y = (fill: number) => 150 - fill * 130;
  let line = `M0 ${y(AFTER_CHECK_IN)}`;
  const full: string[] = [];
  const checkIns: number[] = [];
  let wastedHours = 0;
  for (let start = 0; start < 24; start += checkInHours.value) {
    const end = Math.min(start + checkInHours.value, 24);
    const fullAt = start + (1 - AFTER_CHECK_IN) * HOURS_TO_FULL;
    if (fullAt < end) {
      line += ` L${x(fullAt)} ${y(1)} L${x(end)} ${y(1)}`;
      full.push(`M${x(fullAt)} ${y(1)} L${x(end)} ${y(1)}`);
      wastedHours += end - fullAt;
    } else {
      line += ` L${x(end)} ${y(AFTER_CHECK_IN + (end - start) / HOURS_TO_FULL)}`;
    }
    if (end < 24) {
      line += ` L${x(end)} ${y(AFTER_CHECK_IN)}`;
      checkIns.push(x(end));
    }
  }
  // One decimal, like the preview card.
  wastedHours = Math.round(wastedHours * 10) / 10;
  return { line, area: `${line} L480 150 L0 150 Z`, full: full.join(' '), checkIns, wastedHours };
});

// What the preview station's rates bring in over 7 h 40 min away.
const awayHaul = stock.map((res) => ({
  resourceKey: res.key,
  amount: Math.floor(res.rate * (7 + 40 / 60)),
}));
</script>

<template>
  <div class="min-h-screen bg-ui-bg text-left text-ui-text" :class="{ paused }">
    <section class="hero relative isolate">
      <SiteHeader page="home" :lang="lang" />

      <div class="hero-copy">
        <h1 class="uppercase">
          <span
            class="enter block text-[13px] leading-[1.4] font-semibold tracking-[0.1em] text-ui-amber min-[901px]:text-[14px] min-[901px]:tracking-[0.16em]"
            >{{ copy.kind }}</span
          >
          <span
            class="[animation-delay:80ms] hero-title enter mt-4 block leading-[0.95] font-semibold tracking-[0.02em] text-ui-bright"
            >Orion's Frontier</span
          >
        </h1>
        <p
          class="[animation-delay:160ms] enter mt-5.5 text-[clamp(20px,1.8vw,26px)] leading-tight font-medium text-ui-text"
        >
          {{ copy.claim }}
        </p>
        <p class="[animation-delay:220ms] enter mt-3.5 text-[17px] leading-7 text-ui-soft">
          {{ copy.lead }}
        </p>
        <div
          class="[animation-delay:280ms] enter mt-7 flex flex-wrap items-center gap-x-6 gap-y-3.5"
        >
          <router-link to="/register" class="ui-btn ui-btn-cta h-12 px-6 text-[15px]">
            {{ label.start }}
          </router-link>
          <router-link
            :to="sitePage('guide', lang).path"
            class="text-sm text-ui-soft transition-colors hover:text-ui-bright"
          >
            {{ label.guide }}
          </router-link>
        </div>
      </div>

      <!-- Below the actions on phones, behind the headline on wide screens. -->
      <div class="hero-scene">
        <div class="hero-sink">
          <img
            src="/assets/pages/home-scene.webp"
            :alt="copy.sceneAlt"
            width="2400"
            height="1350"
            fetchpriority="high"
            class="size-full"
          />
          <div class="core-glow ambient" aria-hidden="true"></div>
          <canvas
            ref="scene"
            class="pointer-events-none absolute inset-0 size-full"
            aria-hidden="true"
          ></canvas>
        </div>
      </div>
      <div class="hero-rocks" aria-hidden="true">
        <img src="/assets/pages/home-rock-1.webp" alt="" class="rock-1" />
        <img src="/assets/pages/home-rock-2.webp" alt="" class="rock-2" />
        <img src="/assets/pages/home-rock-3.webp" alt="" class="rock-3" />
      </div>
      <button
        type="button"
        class="pause cursor-pointer rounded-md bg-ui-bg/60 px-2.5 text-[13px] text-ui-muted transition-colors hover:text-ui-bright"
        @click="paused = !paused"
      >
        {{ paused ? copy.resume : copy.pause }}
      </button>

      <!-- Product preview: rises from the hero's bottom edge into the next section. In English like the game. -->
      <div
        lang="en"
        class="hero-preview enter relative z-2 mx-auto [animation-delay:360ms] -mb-28 max-w-5xl px-4 md:px-6"
      >
        <div
          class="rounded-2xl border border-ui-line bg-ui-panel p-2 shadow-[0_24px_48px_rgba(0,0,0,0.5)]"
        >
          <div class="grid gap-2 md:grid-cols-3">
            <div class="ui-card hidden gap-3 rounded-xl p-4 md:flex">
              <div class="flex items-baseline justify-between">
                <span class="font-medium text-ui-bright">Kestrel</span>
                <span class="text-xs text-ui-muted">Station queue</span>
              </div>
              <div class="flex flex-col gap-1.5">
                <div class="flex justify-between text-sm">
                  <span>Core → level 3</span>
                  <span class="ui-num text-ui-cyan">{{ countdown(252) }}</span>
                </div>
                <div class="ui-bar">
                  <div class="h-full w-0 bg-ui-cyan" :style="progress(252, 900)"></div>
                </div>
              </div>
              <div class="flex flex-col gap-1.5">
                <div class="flex justify-between text-sm">
                  <span>Shipyard · 2 Moles</span>
                  <span class="ui-num text-ui-soft">{{ countdown(698) }}</span>
                </div>
                <div class="ui-bar">
                  <div class="h-full w-0 bg-ui-dim" :style="progress(698, 1_200)"></div>
                </div>
              </div>
            </div>

            <div class="ui-card gap-3 rounded-xl p-4">
              <div class="flex items-baseline justify-between">
                <span class="font-medium text-ui-bright">Asteroid belt</span>
                <span class="text-xs text-ui-muted"
                  >{{ molesOut }} {{ molesOut === 1 ? 'Mole' : 'Moles' }} out</span
                >
              </div>
              <div class="flex justify-between text-sm">
                <span class="text-ui-soft">Last delivery</span>
                <span
                  :key="lastDelivery.count"
                  class="ui-num text-ui-amber"
                  :class="{ landed: lastDelivery.count }"
                  >100 {{ lastDelivery.resource }}</span
                >
              </div>
              <div class="flex justify-between text-sm">
                <span class="text-ui-soft">Rock lasts</span>
                <span class="ui-num">2.4 d</span>
              </div>
            </div>

            <div class="ui-card gap-3 rounded-xl p-4">
              <div class="flex items-baseline justify-between">
                <span class="font-medium text-ui-bright">Warehouse</span>
                <span class="text-xs text-ui-muted">Full in 9.1 h</span>
              </div>
              <div v-for="res in stock" :key="res.key" class="flex flex-col gap-1.5">
                <div class="flex justify-between text-sm">
                  <span>{{ res.name }}</span>
                  <span
                    :key="delivered[res.key]"
                    class="ui-num"
                    :class="{ landed: delivered[res.key] }"
                    >{{ stored(res).toLocaleString('en-US') }}</span
                  >
                </div>
                <div class="ui-bar">
                  <div
                    class="h-full w-0 bg-ui-soft transition-[width] duration-[800ms] ease-out"
                    :style="width((stored(res) / capacity) * 100)"
                  ></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="mx-auto overflow-x-clip max-w-6xl px-6 pt-56 pb-24 md:pb-32">
      <h2 v-reveal class="text-[32px] leading-tight font-medium text-ui-bright">
        {{ copy.loop.title }}
      </h2>

      <!-- The loop on wide screens: one load of cargo passes all four steps and lights each up. -->
      <div v-reveal class="relative mt-9 hidden h-24 lg:block" aria-hidden="true">
        <svg
          class="absolute inset-x-0 top-0 h-16 w-full"
          viewBox="0 0 100 20"
          preserveAspectRatio="none"
        >
          <path
            class="loop-back ambient"
            d="M87.5 20 C87.5 1 37.5 1 37.5 20"
            fill="none"
            stroke="#23344c"
            stroke-width="1.5"
            stroke-dasharray="5 5"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <span
          class="absolute top-0.5 left-[62.5%] -translate-x-1/2 bg-ui-bg px-2 text-[13px] whitespace-nowrap text-ui-muted"
        >
          {{ copy.loop.back }}
        </span>
        <div class="loop-rail absolute inset-x-[12.5%] top-16 h-px"></div>
        <div class="absolute inset-x-0 top-16 grid grid-cols-4">
          <span
            v-for="step in steps"
            :key="step.key"
            class="loop-node ambient mx-auto size-3.5 -translate-y-1/2 rounded-full border-2 border-ui-line-strong bg-ui-bg"
          ></span>
        </div>
        <div class="loop-cargo ambient absolute inset-x-[12.5%] top-16 h-0">
          <img src="/assets/resources/carbon.png" alt="" class="-m-3.25 size-6.5 max-w-none" />
        </div>
      </div>

      <div class="mt-8 grid gap-4 md:grid-cols-2 lg:mt-0 lg:grid-cols-4">
        <article
          v-for="step in steps"
          :key="step.key"
          class="loop-card ambient flex flex-col overflow-hidden rounded-xl border border-ui-line bg-ui-card"
          :class="step.key"
        >
          <div class="relative aspect-video overflow-hidden">
            <img
              :src="step.image"
              :alt="step.alt"
              loading="lazy"
              class="ambient h-full w-full object-cover"
            />
            <i class="fire ambient" aria-hidden="true"></i>
            <div
              class="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-ui-card to-transparent"
            ></div>
          </div>
          <div class="flex flex-1 flex-col gap-3 p-5 pt-2">
            <h3 class="text-lg font-medium text-ui-bright">{{ step.title }}</h3>
            <p class="text-[15px] text-ui-soft">{{ step.text }}</p>
            <div v-if="'costs' in step" class="mt-auto flex flex-col gap-1.5">
              <span class="text-[13px] text-ui-muted">{{ step.fact }}</span>
              <CostList :costs="step.costs" />
            </div>
            <p v-else class="ui-num mt-auto text-[13px] text-ui-muted">{{ step.fact }}</p>
          </div>
        </article>
      </div>

      <blockquote v-reveal class="mt-20 border-l-2 border-ui-orange pl-6 md:pl-8">
        <p class="text-[28px] leading-tight font-medium text-ui-bright md:text-[40px]">
          {{ copy.doom[0] }} <span class="text-ui-orange">{{ copy.doom[1] }}</span>
        </p>
        <p class="mt-3 max-w-[36rem] text-[17px] text-ui-soft">
          {{ copy.doom[2] }}
        </p>
      </blockquote>
    </section>

    <section id="frontier" class="scroll-mt-10 border-t border-ui-line">
      <div class="mx-auto max-w-6xl px-6 py-24 md:py-32">
        <h2 v-reveal class="text-[32px] leading-tight font-medium text-ui-bright">
          {{ copy.frontier.title }}
        </h2>
        <p v-reveal class="mt-4 max-w-[36rem] text-[15px] text-ui-soft">
          {{ copy.frontier.lead }}
        </p>
        <FrontierMap :copy="copy.frontier" :paused="paused" @medal="earn">
          <template #medal><div id="new-medal"></div></template>
        </FrontierMap>
      </div>
    </section>

    <section class="border-t border-ui-line">
      <div v-reveal class="mx-auto max-w-6xl px-6 py-24 md:py-32">
        <!-- Heavy and sets inline styles, so it joins once the page is alive. -->
        <AchievementShowcase
          v-if="live"
          :copy="copy.medals"
          :earned="earned"
          new-medal="#new-medal"
          @locked="toMap"
        />
      </div>
    </section>

    <section class="border-t border-ui-line">
      <div
        class="mx-auto grid max-w-6xl items-start gap-12 px-6 py-24 md:grid-cols-[1fr_1.25fr] md:py-32"
      >
        <div v-reveal>
          <h2 class="text-[32px] leading-tight font-medium text-ui-bright">
            {{ copy.schedule.title }}
          </h2>
          <p class="mt-4 max-w-[32rem] text-[15px] text-ui-soft">
            {{ copy.schedule.lead }}
          </p>

          <div lang="en" class="ui-card mt-8 gap-3 rounded-xl p-5">
            <div class="flex items-baseline justify-between">
              <span class="font-medium text-ui-bright">Welcome back</span>
              <span class="ui-num text-xs text-ui-muted">Away 7 h 40 min</span>
            </div>
            <ul class="flex flex-col gap-2.5 text-sm">
              <li class="flex items-center justify-between gap-4">
                <span class="flex items-center gap-2">
                  <span class="h-1.5 w-1.5 rounded-full bg-ui-amber"></span>Hauled
                </span>
                <CostList :costs="awayHaul" />
              </li>
              <li class="flex items-center gap-2">
                <span class="h-1.5 w-1.5 rounded-full bg-ui-green"></span>Core reached level 3
              </li>
              <li class="flex items-center gap-2">
                <span class="h-1.5 w-1.5 rounded-full bg-ui-cyan"></span>2 Moles left the shipyard
              </li>
              <li class="flex items-center gap-2">
                <span class="h-1.5 w-1.5 rounded-full bg-ui-red"></span>Raid on Kestrel repelled
              </li>
            </ul>
          </div>
        </div>

        <div v-reveal="100" class="ui-card gap-4 rounded-2xl p-5 md:p-6">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="font-medium text-ui-bright">{{ copy.schedule.chart }}</span>
            <span
              class="ui-num text-sm"
              :class="day.wastedHours ? 'text-ui-red' : 'text-ui-green'"
              aria-live="polite"
            >
              {{
                day.wastedHours ? copy.schedule.full(decimal(day.wastedHours)) : copy.schedule.fine
              }}
            </span>
          </div>

          <div>
            <svg
              viewBox="0 0 480 160"
              class="w-full overflow-visible"
              role="img"
              :aria-label="copy.schedule.chartAlt(intervalLabel)"
            >
              <defs>
                <linearGradient id="warehouse-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stop-color="#5fd6e6" stop-opacity="0.3" />
                  <stop offset="1" stop-color="#5fd6e6" stop-opacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" x2="480" y1="20" y2="20" stroke="#23344c" stroke-dasharray="4 4" />
              <text x="476" y="14" text-anchor="end" class="fill-ui-muted font-mono text-[11px]">
                {{ copy.schedule.capacity }}
              </text>
              <path class="day-path" :d="day.area" fill="url(#warehouse-fill)" />
              <path
                class="day-path"
                :d="day.line"
                fill="none"
                stroke="#5fd6e6"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
              <path class="day-path" :d="day.full" stroke="#f29a9a" stroke-width="3" />
              <circle v-for="cx in day.checkIns" :key="cx" :cx="cx" cy="150" r="3" fill="#f2bd55" />
            </svg>
            <div class="mt-2 flex justify-between font-mono text-[11px] text-ui-muted">
              <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span
              ><span>24:00</span>
            </div>
          </div>

          <label class="flex flex-col gap-2">
            <span class="flex justify-between text-sm">
              <span class="text-ui-soft">{{ copy.schedule.checkIn }}</span>
              <span class="ui-num text-ui-amber">{{ intervalLabel }}</span>
            </span>
            <input
              v-model.number="checkInHours"
              type="range"
              min="0.5"
              max="12"
              step="0.5"
              class="w-full accent-ui-amber"
              :aria-valuetext="intervalLabel"
            />
          </label>

          <ul class="flex flex-col border-t border-ui-line">
            <li v-for="row in copy.schedule.rows" :key="row.when">
              <button
                type="button"
                class="grid w-full gap-1 border-b border-ui-line py-3 text-left transition-colors hover:bg-ui-panel sm:grid-cols-[10rem_1fr] sm:gap-4"
                :aria-pressed="checkInHours === row.hours"
                @click="checkInHours = row.hours"
              >
                <span
                  class="ui-num text-sm"
                  :class="checkInHours === row.hours ? 'text-ui-amber' : 'text-ui-cyan'"
                  >{{ row.when }}</span
                >
                <span class="text-[15px] text-ui-soft">{{ row.what }}</span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section class="border-t border-ui-line">
      <div
        class="mx-auto grid max-w-6xl gap-10 px-6 py-24 md:grid-cols-[1fr_2fr] md:gap-16 md:py-32"
      >
        <h2 class="text-[32px] leading-tight font-medium text-ui-bright">{{ copy.faq.title }}</h2>
        <dl class="flex flex-col gap-8">
          <div v-for="item in copy.faq.items" :key="item.question">
            <dt class="text-lg font-medium text-ui-bright">{{ item.question }}</dt>
            <dd class="mt-2 max-w-[42rem] text-[17px] leading-7 text-pretty text-ui-soft">
              {{ item.answer }}
              <router-link
                v-if="item.more"
                :to="sitePage(item.more.page, lang).path"
                class="text-ui-cyan underline underline-offset-4 hover:text-ui-bright"
              >
                {{ item.more.text }}
              </router-link>
            </dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="closing relative overflow-hidden border-t border-ui-line">
      <div v-reveal class="mx-auto flex max-w-6xl flex-col items-center px-6 py-24 text-center">
        <Wordmark class="text-[28px] md:text-[44px]" />
        <p class="mt-5 max-w-[32rem] text-[17px] text-ui-soft">
          {{ label.closing }}
        </p>
        <router-link to="/register" class="ui-btn ui-btn-cta mt-8 h-12 px-6 text-[15px]">
          {{ label.start }}
        </router-link>
      </div>
    </section>

    <SiteFooter page="home" :lang="lang" />
  </div>
</template>

<style scoped>
/*
 * The scene keeps its 16:9 frame, so canvas, glow and station always line up. On big screens it
 * stops growing with the width so that station and preview fit the window; everything in the hero
 * is placed by --scene, and the sky goes on to its right.
 */
.hero {
  --scene: min(100vw, max(1440px, 160svh, 72vw));
  overflow-x: clip;
}
.hero-title {
  font-size: clamp(44px, calc(var(--scene) * 0.053), 104px);
  text-shadow: 0 0 48px rgba(242, 189, 85, 0.18);
}
.hero-scene {
  position: absolute;
  inset: 0 auto auto 0;
  z-index: -1;
  width: 100%;
  height: calc(var(--scene) * 0.5625);
  mask-image: linear-gradient(#000 72%, transparent);
}
.hero-sink {
  position: relative;
  width: var(--scene);
  height: 100%;
}
/* The empty right part of the picture, mirrored, so its stars run on without a seam. */
.hero-sink::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 calc(100% - 1px);
  width: 36%;
  background: url('/assets/pages/home-scene.webp') right / auto 100%;
  transform: scaleX(-1);
  mask-image: linear-gradient(to left, #000 40%, transparent);
}
.hero-copy {
  width: min(calc(var(--scene) * 0.33), 560px);
  min-height: calc(var(--scene) * 0.4);
  margin-left: calc(var(--scene) * 0.64);
  padding-top: max(110px, calc(var(--scene) * 0.125));
}
.hero-preview {
  margin-top: 60px;
}
.hero-rocks {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: clip;
  pointer-events: none;
}
.hero-rocks img {
  position: absolute;
  filter: brightness(0.62);
}
.hero-rocks .rock-1 {
  top: 74%;
  left: -3%;
  width: 210px;
  filter: brightness(0.45) blur(1.5px);
}
.hero-rocks .rock-2 {
  top: 88%;
  left: 47%;
  width: 96px;
}
.hero-rocks .rock-3 {
  top: 79%;
  left: 29%;
  width: 64px;
}
.pause {
  position: absolute;
  top: calc(var(--scene) * 0.35);
  left: 24px;
  z-index: 3;
  min-height: 32px;
}
@media (width <= 900px) {
  .hero {
    --scene: 165vw;
  }
  .hero-title {
    font-size: clamp(44px, 5.3vw, 80px);
  }
  .hero-scene {
    position: relative;
    left: -4%;
    width: 165%;
    margin-top: 12px;
  }
  .hero-copy {
    width: auto;
    min-height: 0;
    margin: 0;
    padding: 104px 24px 0;
  }
  .hero-preview {
    margin-top: 0;
  }
  .hero-rocks .rock-1,
  .hero-rocks .rock-3 {
    display: none;
  }
  .pause {
    top: auto;
    bottom: -44px;
    left: 16px;
  }
}
.landed {
  animation: landed 1.1s cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes landed {
  0% {
    color: var(--color-ui-amber);
    scale: 1.12;
  }
}

/* Sits on the station's reactor in the 16:9 scene, so it follows the station. */
.core-glow {
  position: absolute;
  left: 39.5%;
  top: 45.4%;
  width: 11%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(
    rgba(150, 235, 245, 0.5),
    rgba(95, 214, 230, 0.15) 45%,
    transparent 70%
  );
  mix-blend-mode: screen;
  animation: pulse 2.6s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.45;
    scale: 0.85;
  }
}

.loop-rail {
  background: repeating-linear-gradient(to right, #23344c 0 6px, transparent 6px 12px);
}
.loop-back {
  animation: loop-back 1.2s linear infinite;
}
@keyframes loop-back {
  to {
    stroke-dashoffset: -10;
  }
}

/* One round of 12 s: the cargo stops 3 s at each step, and that step comes alive. */
.loop-cargo {
  opacity: 0;
}
.fire {
  position: absolute;
  border-radius: 50%;
  translate: -50% -50%;
  mix-blend-mode: screen;
  opacity: 0;
}
.mine .fire {
  top: 76%;
  left: 50%;
  width: 46%;
  height: 34%;
  background: radial-gradient(
    rgba(255, 150, 70, 0.95),
    rgba(255, 110, 40, 0.3) 45%,
    transparent 70%
  );
}
.build .fire {
  top: 47%;
  left: 50%;
  width: 44%;
  aspect-ratio: 1;
  background: radial-gradient(
    rgba(170, 220, 255, 0.95),
    rgba(80, 150, 255, 0.35) 40%,
    transparent 70%
  );
}
.raid .fire {
  top: 70%;
  left: 87%;
  width: 46%;
  aspect-ratio: 1;
  background: radial-gradient(#fff, rgba(255, 170, 80, 0.7) 25%, transparent 65%);
}
.salvage .fire {
  top: 62%;
  left: 72%;
  width: 60%;
  height: 62%;
  background: radial-gradient(rgba(190, 120, 255, 0.8), transparent 68%);
}
@media (prefers-reduced-motion: no-preference) {
  .loop-cargo {
    animation: cargo 12s linear infinite;
  }
  .loop-card {
    animation: lit 12s linear infinite;
  }
  .loop-card img {
    animation: push 12s linear infinite;
  }
  .loop-card.raid img {
    animation-name: recoil;
  }
  .fire {
    animation: fire 12s linear infinite;
  }
  .loop-node {
    animation: node 12s linear infinite;
  }
  .loop-node:nth-child(2),
  .loop-card.build,
  .loop-card.build :is(img, .fire) {
    animation-delay: 3s;
  }
  .loop-node:nth-child(3),
  .loop-card.raid,
  .loop-card.raid :is(img, .fire) {
    animation-delay: 6s;
  }
  .loop-node:nth-child(4),
  .loop-card.salvage,
  .loop-card.salvage :is(img, .fire) {
    animation-delay: 9s;
  }

  /* Depth while scrolling; browsers without scroll timelines show a still picture. */
  @supports ((animation-timeline: scroll()) and (animation-range: 0% 100%)) {
    .hero-rocks img {
      animation: float-by linear both;
      animation-timeline: scroll();
      animation-range: 0 110vh;
    }
    .rock-1 {
      --rise: -460px;
      --turn: 38deg;
    }
    .rock-2 {
      --rise: -210px;
      --turn: -30deg;
    }
    .rock-3 {
      --rise: -120px;
      --turn: 50deg;
    }
    .hero-sink {
      animation: sink linear both;
      animation-timeline: scroll();
      animation-range: 0 100vh;
    }
  }
}
@keyframes float-by {
  to {
    translate: 0 var(--rise);
    rotate: var(--turn);
  }
}
@keyframes sink {
  to {
    translate: 0 90px;
    scale: 1.04;
  }
}
@keyframes cargo {
  0%,
  2% {
    transform: translateX(0);
    opacity: 0;
  }
  5%,
  18% {
    transform: translateX(0);
    opacity: 1;
  }
  25%,
  43% {
    transform: translateX(33.333%);
  }
  50%,
  68% {
    transform: translateX(66.666%);
  }
  75%,
  93% {
    transform: translateX(100%);
    opacity: 1;
  }
  98%,
  100% {
    transform: translateX(100%);
    opacity: 0;
  }
}
@keyframes lit {
  0%,
  24% {
    border-color: rgba(242, 189, 85, 0.75);
    box-shadow: 0 0 34px rgba(242, 189, 85, 0.12);
  }
  29%,
  96% {
    border-color: var(--color-ui-line);
    box-shadow: none;
  }
}
@keyframes node {
  0%,
  24% {
    border-color: var(--color-ui-amber);
  }
  29%,
  96% {
    border-color: var(--color-ui-line-strong);
  }
}
@keyframes push {
  0% {
    scale: 1;
  }
  22% {
    scale: 1.07;
  }
  34%,
  100% {
    scale: 1;
  }
}
@keyframes recoil {
  0%,
  5% {
    scale: 1;
    translate: 0;
  }
  6% {
    scale: 1.05;
    translate: -9px 5px;
  }
  12% {
    scale: 1.03;
    translate: 0;
  }
  14.5% {
    scale: 1.05;
    translate: -7px 4px;
  }
  22% {
    scale: 1.05;
    translate: 0;
  }
  34%,
  100% {
    scale: 1;
    translate: 0;
  }
}
@keyframes fire {
  0% {
    opacity: 0;
  }
  3% {
    opacity: 0.9;
  }
  6% {
    opacity: 0.45;
  }
  9% {
    opacity: 0.95;
  }
  12% {
    opacity: 0.5;
  }
  15% {
    opacity: 0.95;
  }
  19% {
    opacity: 0.55;
  }
  25%,
  100% {
    opacity: 0;
  }
}
.paused .ambient {
  animation-play-state: paused;
}

.day-path {
  transition: d 400ms cubic-bezier(0.22, 1, 0.36, 1);
}

.closing {
  background: radial-gradient(60% 80% at 50% 100%, rgba(242, 189, 85, 0.08), transparent);
}

/* Longhands, so the [animation-delay:…] utilities on each element still apply. */
.enter {
  animation-name: enter;
  animation-duration: 700ms;
  animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  animation-fill-mode: both;
}
@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
}
.reveal {
  opacity: 0;
  transform: translateY(24px);
  transition:
    opacity 700ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 700ms cubic-bezier(0.22, 1, 0.36, 1);
}
.reveal.revealed {
  opacity: 1;
  transform: none;
}

@media (prefers-reduced-motion: reduce) {
  .enter,
  .landed,
  .core-glow,
  .loop-back {
    animation: none;
  }
  .reveal {
    opacity: 1;
    transform: none;
    transition: none;
  }
}
</style>
