<script setup lang="ts">
import { computed } from 'vue';
import { ResearchLaneSchema } from '@orions-frontier/shared';
import { sitePage, type SiteLang } from '../../shared/lib/site-pages.js';
import { dataCopy } from './data-copy.js';
import { buildingEntries, defenseEntries, researchEntries } from './data-tables.js';
import DataTable from './DataTable.vue';
import { siteLabels } from './labels.js';
import SiteLayout from './SiteLayout.vue';

const { lang } = defineProps<{ lang: SiteLang }>();
const copy = computed(() => dataCopy[lang]);
const label = computed(() => siteLabels[lang]);

const sections = computed(() => [
  {
    id: 'buildings',
    ...copy.value.buildings,
    groups: [{ title: '', entries: buildingEntries(lang) }],
  },
  {
    id: 'defense',
    ...copy.value.defense,
    groups: [{ title: '', entries: defenseEntries(lang) }],
  },
  {
    id: 'research',
    ...copy.value.research,
    groups: ResearchLaneSchema.options.map((lane) => ({
      title: copy.value.lanes[lane],
      entries: researchEntries(lang, lane),
    })),
  },
]);
const link = 'text-ui-cyan underline underline-offset-4 hover:text-ui-bright';
</script>

<template>
  <SiteLayout page="data" :lang="lang" :title="copy.title" :lead="copy.lead">
    <p class="mt-5 flex max-w-[42rem] flex-wrap gap-x-6 gap-y-2 text-[15px] text-ui-soft">
      <span class="w-full">{{ copy.use.text }}</span>
      <a :href="copy.use.licenseUrl" :class="link">{{ copy.use.license }}</a>
      <a href="/api/docs" :class="link">{{ copy.use.api }}</a>
      <a href="/api/game-data" :class="link">{{ copy.use.json }}</a>
    </p>
    <nav class="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-[15px]" :aria-label="copy.contents">
      <a v-for="{ id, title } in sections" :key="id" :href="`#${id}`" :class="link">{{ title }}</a>
      <a href="#formulas" :class="link">{{ copy.formulas.title }}</a>
      <router-link :to="sitePage('ships', lang).path" :class="link">
        {{ label.allShips }}
      </router-link>
    </nav>

    <section
      v-for="section in sections"
      :id="section.id"
      :key="section.id"
      class="mt-20 scroll-mt-8"
    >
      <h2 class="text-[28px] leading-tight font-medium text-ui-bright">{{ section.title }}</h2>
      <p class="mt-3 max-w-[42rem] text-[15px] text-pretty text-ui-soft">{{ section.text }}</p>
      <div v-for="group in section.groups" :key="group.title" class="mt-8">
        <h3 v-if="group.title" class="mb-4 text-xl font-medium text-ui-bright">
          {{ group.title }}
        </h3>
        <div class="flex flex-col gap-3">
          <DataTable
            v-for="entry in group.entries"
            :key="entry.key"
            :entry="entry"
            :levels="copy.levels"
            :requires="label.requires"
          />
        </div>
      </div>
    </section>

    <section id="formulas" class="mt-20 scroll-mt-8">
      <h2 class="text-[28px] leading-tight font-medium text-ui-bright">
        {{ copy.formulas.title }}
      </h2>
      <p class="mt-3 max-w-[42rem] text-[15px] text-pretty text-ui-soft">
        {{ copy.formulas.text }}
      </p>
      <dl class="mt-8 grid max-w-4xl gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[13rem_1fr]">
        <template v-for="[term, text] in copy.formulas.list" :key="term">
          <dt class="font-medium text-ui-bright">{{ term }}</dt>
          <dd class="-mt-2 text-pretty text-ui-soft sm:mt-0">{{ text }}</dd>
        </template>
      </dl>
    </section>
  </SiteLayout>
</template>
