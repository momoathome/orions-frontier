<script setup lang="ts">
import { computed } from 'vue';
import { sitePage, type SiteLang } from '../../shared/lib/site-pages.js';
import { guideCopy } from './guide-copy.js';
import { siteLabels } from './labels.js';
import SiteLayout from './SiteLayout.vue';

const { lang } = defineProps<{ lang: SiteLang }>();
const copy = computed(() => guideCopy[lang]);
</script>

<template>
  <SiteLayout page="guide" :lang="lang" :title="copy.title" :lead="copy.lead">
    <nav class="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-[15px]" :aria-label="copy.contents">
      <a
        v-for="section in copy.sections"
        :key="section.id"
        :href="`#${section.id}`"
        class="text-ui-cyan underline underline-offset-4 hover:text-ui-bright"
      >
        {{ section.title }}
      </a>
    </nav>

    <section class="mt-14 max-w-[42rem]">
      <h2 class="text-[28px] leading-tight font-medium text-ui-bright">{{ copy.steps.title }}</h2>
      <p class="mt-3 text-[15px] text-ui-soft">{{ copy.steps.text }}</p>
      <ol
        class="mt-5 flex list-decimal flex-col gap-2.5 pl-6 text-[17px] leading-7 text-pretty text-ui-soft marker:font-mono marker:text-sm marker:text-ui-amber"
      >
        <li v-for="item in copy.steps.items" :key="item" class="pl-2">{{ item }}</li>
      </ol>
    </section>

    <section
      v-for="section in copy.sections"
      :id="section.id"
      :key="section.id"
      class="mt-16 grid scroll-mt-20 items-start gap-8 border-t border-ui-line pt-16 md:grid-cols-[minmax(0,42rem)_1fr] md:gap-14"
    >
      <div>
        <h2 class="text-[28px] leading-tight font-medium text-ui-bright">{{ section.title }}</h2>
        <p
          v-for="paragraph in section.text"
          :key="paragraph"
          class="mt-4 text-[17px] leading-7 text-pretty text-ui-soft"
        >
          {{ paragraph }}
        </p>
        <dl
          v-if="section.list"
          class="mt-6 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[11rem_1fr]"
        >
          <template v-for="[term, text] in section.list" :key="term">
            <dt class="font-medium text-ui-bright">{{ term }}</dt>
            <dd class="-mt-2 text-ui-soft sm:mt-0">{{ text }}</dd>
          </template>
        </dl>
      </div>
      <img
        v-if="section.image"
        :src="section.image.src"
        :alt="section.image.alt"
        loading="lazy"
        class="aspect-[4/3] w-full rounded-xl border border-ui-line object-cover"
      />
    </section>

    <p class="mt-16 border-t border-ui-line pt-10 text-[17px]">
      <router-link
        :to="sitePage('ships', lang).path"
        class="text-ui-cyan underline underline-offset-4 hover:text-ui-bright"
      >
        {{ siteLabels[lang].allShips }}
      </router-link>
    </p>
  </SiteLayout>
</template>
