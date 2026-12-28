<script setup lang="ts">
import { computed } from 'vue';
import { useScrollRestoration } from 'vue-router/experimental';
import { sitePage, type SiteLang, type SitePageKey } from '../../shared/lib/site-pages.js';
import { Wordmark } from '../auth/index.js';
import { siteLabels } from './labels.js';

const { page, lang } = defineProps<{ page: SitePageKey; lang: SiteLang }>();
const label = computed(() => siteLabels[lang]);
const other = computed(() => (lang === 'en' ? 'de' : 'en'));
const links = ['guide', 'ships', 'data', 'compare'] as const;
// Here because every public page has this header; the map does not scroll.
if (!import.meta.env.SSR) useScrollRestoration();
</script>

<template>
  <header class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-6">
    <router-link :to="sitePage('home', lang).path" class="text-[13px] sm:text-[15px]">
      <Wordmark />
    </router-link>
    <nav class="flex items-center gap-3 text-sm whitespace-nowrap text-ui-soft sm:gap-6">
      <!-- Phones find these in the footer. -->
      <router-link
        v-for="key in links"
        :key="key"
        :to="sitePage(key, lang).path"
        class="hidden transition-colors hover:text-ui-bright lg:block"
        exact-active-class="text-ui-bright"
      >
        {{ label[key] }}
      </router-link>
      <router-link
        :to="sitePage(page, other).path"
        :lang="other"
        :hreflang="other"
        class="hidden transition-colors hover:text-ui-bright lg:block"
      >
        {{ siteLabels[other].language }}
      </router-link>
      <router-link to="/login" class="transition-colors hover:text-ui-bright">
        {{ label.login }}
      </router-link>
      <router-link to="/register" class="ui-btn ui-btn-cta h-9">{{ label.play }}</router-link>
    </nav>
  </header>
</template>
