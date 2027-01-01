<script setup lang="ts">
import { computed } from 'vue';
import { sitePage, type SiteLang, type SitePageKey } from '../../shared/lib/site-pages.js';
import { Wordmark } from '../auth/index.js';
import { LegalLinks } from '../legal/index.js';
import { siteLabels } from './labels.js';

const { page, lang } = defineProps<{ page: SitePageKey; lang: SiteLang }>();
const label = computed(() => siteLabels[lang]);
const other = computed(() => (lang === 'en' ? 'de' : 'en'));
const links = ['guide', 'mining', 'ships', 'data', 'compare'] as const;
</script>

<template>
  <footer class="border-t border-ui-line">
    <div
      class="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4 text-sm text-ui-muted"
    >
      <Wordmark class="text-[12px] text-ui-muted" />
      <nav class="flex flex-wrap gap-x-4 gap-y-2" :aria-label="label.pages">
        <router-link
          v-for="key in links"
          :key="key"
          :to="sitePage(key, lang).path"
          class="transition-colors hover:text-ui-text"
        >
          {{ label[key] }}
        </router-link>
        <router-link
          :to="sitePage(page, other).path"
          :lang="other"
          :hreflang="other"
          class="transition-colors hover:text-ui-text"
        >
          {{ siteLabels[other].language }}
        </router-link>
      </nav>
      <LegalLinks />
    </div>
  </footer>
</template>
