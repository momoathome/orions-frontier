<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { useScrollRestoration } from 'vue-router/experimental';
import { sitePage, type SiteLang, type SitePageKey } from '../../shared/lib/site-pages.js';
import { Wordmark } from '../auth/index.js';
import { compareCopy } from './compare-copy.js';
import { dataCopy } from './data-copy.js';
import { guideCopy } from './guide-copy.js';
import { siteLabels } from './labels.js';

const { page, lang } = defineProps<{ page: SitePageKey; lang: SiteLang }>();
const label = computed(() => siteLabels[lang]);
const other = computed(() => (lang === 'en' ? 'de' : 'en'));
const links = ['guide', 'ships', 'data', 'compare'] as const;
type Link = (typeof links)[number];
// Here because every public page has this header; the map does not scroll.
if (!import.meta.env.SSR) useScrollRestoration();

/** What waits on each page, taken from the page itself. */
const sections = computed(() => {
  const data = dataCopy[lang];
  return {
    guide: [
      { id: '', title: guideCopy[lang].steps.title },
      ...guideCopy[lang].sections.map(({ id, title }) => ({ id, title })),
    ],
    data: [
      { id: 'buildings', title: data.buildings.title },
      { id: 'defense', title: data.defense.title },
      { id: 'research', title: data.research.title },
      { id: 'formulas', title: data.formulas.title },
    ],
  };
});
const ships = [
  { name: 'Titan', image: '/assets/spacecrafts/titan.webp', group: 'miners' },
  { name: 'Reaper', image: '/assets/spacecrafts/reaper.webp', group: 'warships' },
  { name: 'Settler', image: '/assets/spacecrafts/settler.webp', group: 'support' },
];
const to = (key: Link, id = '') => ({ path: sitePage(key, lang).path, hash: id && `#${id}` });

const PREVIEW_WIDTH = 460;
const nav = useTemplateRef<HTMLElement>('nav');
const sheet = useTemplateRef<HTMLElement>('sheet');
/** The preview below the links; it opens for the mouse only, everything in it is one click further too. */
const preview = ref<Link | null>(null);
/** Loads its pictures only once somebody looks. */
const previewUsed = ref(false);
/** Where the underline and the preview are; both glide from link to link. */
const mark = ref({ on: false, left: 0, width: 0, preview: 0, from: 0 });
let closing: number | undefined;

function point(event: Event, key: Link | null) {
  const link = event.currentTarget;
  if (!(link instanceof HTMLElement) || !nav.value) return;
  window.clearTimeout(closing);
  const before = preview.value ? links.indexOf(preview.value) : -1;
  const mouse = event instanceof PointerEvent && event.pointerType === 'mouse';
  preview.value = mouse ? key : null;
  if (preview.value) previewUsed.value = true;
  const next = key ? links.indexOf(key) : -1;
  mark.value = {
    on: true,
    left: link.offsetLeft + 12,
    width: link.offsetWidth - 24,
    preview: key
      ? Math.min(link.offsetLeft - 6, nav.value.offsetWidth - PREVIEW_WIDTH)
      : mark.value.preview,
    from: before < 0 || next < 0 ? 0 : next > before ? 24 : -24,
  };
}
function close() {
  window.clearTimeout(closing);
  preview.value = null;
  mark.value = { ...mark.value, on: false };
}
const closeSoon = () => (closing = window.setTimeout(close, 220));
const keepOpen = () => {
  window.clearTimeout(closing);
};
const onEscape = ({ key }: KeyboardEvent) => {
  if (key === 'Escape') close();
};

// Out of the way when scrolling down, back as soon as it goes up.
const solid = ref(false);
const away = ref(false);
let lastY = 0;
function onScroll() {
  const y = window.scrollY;
  solid.value = y > 30;
  if (Math.abs(y - lastY) <= 6) return;
  away.value = y > lastY && y > 300;
  if (away.value) close();
  lastY = y;
}
onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('keydown', onEscape);
  onScroll();
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('keydown', onEscape);
  window.clearTimeout(closing);
});
const px = (value: number) => `${value}px`;
</script>

<template>
  <header class="site-header fixed inset-x-0 top-0 z-20 border-b" :class="{ solid, away }">
    <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-6 sm:gap-3">
      <router-link :to="sitePage('home', lang).path" class="text-[11px] sm:text-[15px]">
        <Wordmark class="max-sm:tracking-[0.1em]" />
      </router-link>
      <nav
        ref="nav"
        class="relative flex items-center gap-2 text-sm whitespace-nowrap text-ui-soft lg:gap-1"
        @pointerenter="keepOpen"
        @pointerleave="closeSoon"
        @focusout="close"
      >
        <router-link
          v-for="key in links"
          :key="key"
          :to="sitePage(key, lang).path"
          class="hidden px-3 py-2.5 transition-colors hover:text-ui-bright lg:block"
          :class="{ 'text-ui-bright': preview === key }"
          exact-active-class="text-ui-bright"
          @pointerenter="point($event, key)"
          @focus="point($event, key)"
          @click="close"
        >
          {{ label[key] }}
        </router-link>
        <router-link
          :to="sitePage(page, other).path"
          :lang="other"
          :hreflang="other"
          class="hidden px-3 py-2.5 transition-colors hover:text-ui-bright lg:block"
          @pointerenter="point($event, null)"
          @focus="point($event, null)"
        >
          {{ siteLabels[other].language }}
        </router-link>
        <router-link
          to="/login"
          class="hidden px-3 py-2.5 transition-colors hover:text-ui-bright lg:block"
          @pointerenter="point($event, null)"
          @focus="point($event, null)"
        >
          {{ label.login }}
        </router-link>
        <router-link to="/register" class="ui-btn ui-btn-cta h-10 px-3 sm:px-4 lg:ml-2 lg:h-9">
          {{ label.play }}
        </router-link>
        <button
          type="button"
          class="ui-btn px-3 text-ui-text sm:px-4 lg:hidden"
          popovertarget="site-menu"
        >
          {{ label.menu }}
        </button>

        <span
          class="underline-mark"
          :class="{ on: mark.on }"
          :style="
            mark.width
              ? { transform: `translateX(${mark.left}px) scaleX(${mark.width})` }
              : undefined
          "
        ></span>
        <div
          v-if="previewUsed"
          class="preview hidden whitespace-normal lg:block"
          :class="{ on: preview }"
          :style="{ transform: `translateX(${mark.preview}px)`, '--from': px(mark.from) }"
          @click="close"
        >
          <div v-for="key in ['guide', 'data'] as const" v-show="preview === key" :key="key">
            <ul class="-mx-2.5 grid gap-0.5">
              <li v-for="section in sections[key]" :key="section.id">
                <router-link
                  :to="to(key, section.id)"
                  class="block rounded-md px-2.5 py-2 transition-colors hover:bg-ui-card hover:text-ui-bright"
                >
                  {{ section.title }}
                </router-link>
              </li>
            </ul>
          </div>
          <div v-show="preview === 'ships'">
            <ul class="mb-3 grid grid-cols-3 gap-2.5">
              <li v-for="ship in ships" :key="ship.name">
                <router-link :to="to('ships', ship.group)" class="group text-ui-bright">
                  <span class="block overflow-hidden rounded-md">
                    <img
                      :src="ship.image"
                      alt=""
                      class="aspect-[4/3] w-full object-cover transition-transform duration-400 group-hover:scale-105"
                    />
                  </span>
                  <span class="mt-1.5 block">{{ ship.name }}</span>
                </router-link>
              </li>
            </ul>
            {{ label.allShips }}
          </div>
          <div v-show="preview === 'compare'">{{ compareCopy[lang].lead }}</div>
        </div>
      </nav>
    </div>

    <!-- Phones and tablets. -->
    <nav
      id="site-menu"
      ref="sheet"
      popover
      class="site-menu flex-col px-6 pt-19 pb-7 text-ui-text"
      :aria-label="label.pages"
      @click="sheet?.hidePopover()"
    >
      <button type="button" class="ui-btn absolute top-3 right-6 text-ui-text">
        {{ label.close }}
      </button>
      <router-link
        v-for="key in links"
        :key="key"
        :to="sitePage(key, lang).path"
        class="row"
        exact-active-class="text-ui-amber"
      >
        {{ label[key] }}
      </router-link>
      <router-link to="/login" class="row">{{ label.login }}</router-link>
      <router-link :to="sitePage(page, other).path" :lang="other" :hreflang="other" class="row">
        {{ siteLabels[other].language }}
      </router-link>
      <router-link to="/register" class="ui-btn ui-btn-cta mt-5 h-12 text-[15px]">
        {{ label.start }}
      </router-link>
    </nav>
  </header>
</template>

<style scoped>
.site-header {
  --glide: cubic-bezier(0.22, 1, 0.36, 1);
  border-color: transparent;
  transition:
    translate 350ms var(--glide),
    background-color 300ms,
    border-color 300ms;
}
.site-header.solid {
  border-color: var(--color-ui-line);
  background-color: rgb(6 10 18 / 0.88);
  backdrop-filter: blur(12px);
}
/* Phones keep it: there is too little room to find it again by chance. */
@media (width >= 64rem) {
  .site-header.away:not(:focus-within) {
    translate: 0 -100%;
  }
}

.underline-mark {
  position: absolute;
  bottom: 2px;
  left: 0;
  width: 1px;
  height: 2px;
  background: var(--color-ui-amber);
  transform-origin: 0 0;
  opacity: 0;
  transition:
    transform 320ms var(--glide),
    opacity 200ms;
}
.underline-mark.on {
  opacity: 1;
}
@media (width < 64rem) {
  .underline-mark {
    display: none;
  }
}

.preview {
  position: absolute;
  top: calc(100% + 11px);
  left: 0;
  width: 460px;
  padding: 18px;
  border: 1px solid var(--color-ui-line-strong);
  border-radius: 12px;
  background: var(--color-ui-panel);
  box-shadow: 0 24px 48px rgb(0 0 0 / 0.55);
  visibility: hidden;
  opacity: 0;
  translate: 0 -6px;
  /* While it is closed it jumps to the next link instead of gliding there. */
  transition:
    opacity 160ms,
    translate 200ms var(--glide),
    visibility 160ms;
}
.preview.on {
  visibility: visible;
  opacity: 1;
  translate: 0;
  transition:
    opacity 160ms,
    translate 200ms var(--glide),
    transform 320ms var(--glide),
    visibility 160ms;
}
/* Bridges the gap to the links, so the mouse does not lose it on the way. */
.preview::before {
  content: '';
  position: absolute;
  inset: -14px 0 100%;
}
.preview > div {
  animation: preview-in 220ms var(--glide);
}
@keyframes preview-in {
  from {
    opacity: 0;
    translate: var(--from, 0) 0;
  }
}

.site-menu {
  position: fixed;
  inset: 0 0 auto;
  width: auto;
  border-bottom: 1px solid var(--color-ui-line-strong);
  background: var(--color-ui-panel);
  opacity: 0;
  translate: 0 -16px;
  transition:
    translate 300ms var(--glide),
    opacity 200ms,
    display 300ms allow-discrete,
    overlay 300ms allow-discrete;
}
.site-menu:popover-open {
  display: flex;
  opacity: 1;
  translate: 0;
}
@starting-style {
  .site-menu:popover-open {
    opacity: 0;
    translate: 0 -16px;
  }
}
.site-menu::backdrop {
  background: rgb(3 6 12 / 0.6);
}
.row {
  display: flex;
  min-height: 52px;
  align-items: center;
  border-bottom: 1px solid var(--color-ui-line);
  font-size: 20px;
}

@media (prefers-reduced-motion: reduce) {
  .site-header,
  .underline-mark,
  .preview,
  .preview.on {
    transition-property: opacity, visibility, background-color;
  }
  .preview > div {
    animation: none;
  }
  .site-menu {
    translate: 0;
  }
}
</style>
