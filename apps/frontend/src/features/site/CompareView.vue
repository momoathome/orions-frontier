<script setup lang="ts">
import { computed } from 'vue';
import { sitePage, type SiteLang } from '../../shared/lib/site-pages.js';
import { compareCopy } from './compare-copy.js';
import { siteLabels } from './labels.js';
import SiteLayout from './SiteLayout.vue';

const { lang } = defineProps<{ lang: SiteLang }>();
const copy = computed(() => compareCopy[lang]);
</script>

<template>
  <SiteLayout page="compare" :lang="lang" :title="copy.title" :lead="copy.lead">
    <section class="mt-16 max-w-[42rem]">
      <h2 class="text-[28px] leading-tight font-medium text-ui-bright">{{ copy.same.title }}</h2>
      <ul
        class="mt-5 flex list-disc flex-col gap-2 pl-5 text-[17px] leading-7 text-ui-soft marker:text-ui-amber"
      >
        <li v-for="item in copy.same.items" :key="item" class="pl-1">{{ item }}</li>
      </ul>
    </section>

    <section class="mt-20">
      <h2 class="text-[28px] leading-tight font-medium text-ui-bright">{{ copy.table.title }}</h2>
      <!-- Phones stack each row: topic, classics, ours. -->
      <table class="mt-6 block w-full text-[15px] md:table">
        <thead class="hidden md:table-header-group">
          <tr class="border-b border-ui-line-strong text-left text-ui-muted">
            <th scope="col" class="w-[15%] py-3 pr-6 font-medium">{{ copy.table.topic }}</th>
            <th scope="col" class="w-[37%] py-3 pr-6 font-medium">{{ copy.table.classic }}</th>
            <th scope="col" class="py-3 font-medium text-ui-amber">Orion's Frontier</th>
          </tr>
        </thead>
        <tbody class="block md:table-row-group">
          <tr
            v-for="[topic, classic, ours] in copy.table.rows"
            :key="topic"
            class="block border-b border-ui-line py-5 align-top md:table-row md:py-0"
          >
            <th
              scope="row"
              class="block text-left font-medium text-ui-bright md:table-cell md:py-5 md:pr-6"
            >
              {{ topic }}
            </th>
            <td class="mt-2 block text-ui-muted md:table-cell md:py-5 md:pr-6">
              <span class="font-medium md:hidden">{{ copy.table.classic }}: </span>{{ classic }}
            </td>
            <td class="mt-2 block text-ui-text md:table-cell md:py-5">
              <span class="font-medium text-ui-amber md:hidden">Orion's Frontier: </span>{{ ours }}
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-for="section in copy.sections" :key="section.title" class="mt-16 max-w-[42rem]">
      <h2 class="text-[28px] leading-tight font-medium text-ui-bright">{{ section.title }}</h2>
      <p
        v-for="paragraph in section.text"
        :key="paragraph"
        class="mt-4 text-[17px] leading-7 text-pretty text-ui-soft"
      >
        {{ paragraph }}
      </p>
    </section>

    <p class="mt-12 text-[17px]">
      <router-link
        :to="sitePage('guide', lang).path"
        class="text-ui-cyan underline underline-offset-4 hover:text-ui-bright"
      >
        {{ siteLabels[lang].readGuide }}
      </router-link>
    </p>
    <p class="mt-10 text-[13px] text-ui-muted">{{ copy.note }}</p>
  </SiteLayout>
</template>
