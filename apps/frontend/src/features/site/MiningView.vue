<script setup lang="ts">
import { computed } from 'vue';
import { spacecrafts } from '@orions-frontier/game-config';
import { sitePage, type SiteLang } from '../../shared/lib/site-pages.js';
import { numberFormat, researchEntries } from './data-tables.js';
import { miningCopy } from './mining-copy.js';
import { MINING_DISTANCES, miningYield } from './mining-yields.js';
import SiteLayout from './SiteLayout.vue';

const { lang } = defineProps<{ lang: SiteLang }>();
const copy = computed(() => miningCopy[lang]);
const research = computed(() => researchEntries(lang, 'extraction'));

const miners = spacecrafts.filter(({ role }) => role === 'miner');
const rows = computed(() => {
  const number = numberFormat(lang);
  return MINING_DISTANCES.map((distance) => ({
    distance: number(distance),
    cells: miners.flatMap(({ key }) => {
      const { minutes, perHour } = miningYield(key, distance);
      return [`${minutes} min`, number(perHour)];
    }),
  }));
});
const heading = 'text-[28px] leading-tight font-medium text-ui-bright';
const paragraph = 'mt-4 text-[17px] leading-7 text-pretty text-ui-soft';
</script>

<template>
  <SiteLayout page="mining" :lang="lang" :title="copy.title" :lead="copy.lead">
    <section class="mt-16 grid items-start gap-8 md:grid-cols-[minmax(0,42rem)_1fr] md:gap-14">
      <div>
        <h2 :class="heading">{{ copy.planets.title }}</h2>
        <p v-for="text in copy.planets.text" :key="text" :class="paragraph">{{ text }}</p>
      </div>
      <img
        src="/assets/spacecrafts/titan.webp"
        :alt="copy.imageAlt"
        class="aspect-[4/3] w-full rounded-xl border border-ui-line object-cover"
      />
    </section>

    <section class="mt-16 max-w-[50rem]">
      <h2 id="yields" :class="heading">{{ copy.yields.title }}</h2>
      <p v-for="text in copy.yields.text" :key="text" :class="paragraph">{{ text }}</p>
      <div class="mt-6 overflow-x-auto" role="region" aria-labelledby="yields" tabindex="0">
        <table class="w-full text-[15px]">
          <thead>
            <tr class="border-b border-ui-line-strong text-left text-ui-muted">
              <th scope="col" class="sticky left-0 bg-ui-bg py-3 pr-6 font-medium">
                {{ copy.yields.distance }}
              </th>
              <template v-for="ship in miners" :key="ship.key">
                <th scope="col" class="py-3 pr-6 font-medium">
                  {{ copy.yields.round(ship.name) }}
                </th>
                <th scope="col" class="py-3 pr-6 font-medium">
                  {{ copy.yields.perHour(ship.name) }}
                </th>
              </template>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.distance" class="border-b border-ui-line">
              <th
                scope="row"
                class="ui-num sticky left-0 bg-ui-bg py-3 pr-6 text-left font-medium text-ui-bright"
              >
                {{ row.distance }}
              </th>
              <td
                v-for="(cell, index) in row.cells"
                :key="index"
                class="ui-num py-3 pr-6 whitespace-nowrap"
              >
                {{ cell }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="mt-16 max-w-[42rem]">
      <h2 :class="heading">{{ copy.rivals.title }}</h2>
      <p v-for="text in copy.rivals.text" :key="text" :class="paragraph">{{ text }}</p>
    </section>

    <section class="mt-16 max-w-[42rem]">
      <h2 :class="heading">{{ copy.tips.title }}</h2>
      <ul
        class="mt-5 flex list-disc flex-col gap-2 pl-5 text-[17px] leading-7 text-ui-soft marker:text-ui-amber"
      >
        <li v-for="item in copy.tips.items" :key="item" class="pl-1">{{ item }}</li>
      </ul>
    </section>

    <section class="mt-16 max-w-[50rem]">
      <h2 :class="heading">{{ copy.research.title }}</h2>
      <p :class="paragraph">{{ copy.research.text }}</p>
      <dl class="mt-6 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[17rem_1fr]">
        <template v-for="entry in research" :key="entry.key">
          <dt class="font-medium text-ui-bright">{{ entry.name }}</dt>
          <dd class="-mt-2 text-pretty text-ui-soft sm:mt-0">{{ entry.description }}</dd>
        </template>
      </dl>
    </section>

    <ul class="mt-16 flex flex-col gap-3 border-t border-ui-line pt-10 text-[17px]">
      <li v-for="{ page, hash, text } in copy.more" :key="page">
        <router-link
          :to="{ path: sitePage(page, lang).path, hash: hash ?? '' }"
          class="text-ui-cyan underline underline-offset-4 hover:text-ui-bright"
        >
          {{ text }}
        </router-link>
      </li>
    </ul>
  </SiteLayout>
</template>
