<script setup lang="ts">
import { computed } from 'vue';
import type { SiteLang, SitePageKey } from '../../shared/lib/site-pages.js';
import { siteLabels } from './labels.js';
import SiteFooter from './SiteFooter.vue';
import SiteHeader from './SiteHeader.vue';

/** Frame of the reading pages: title, lead, content and the way into the game. */
const { lang } = defineProps<{ page: SitePageKey; lang: SiteLang; title: string; lead: string }>();
defineSlots<{ default(): unknown }>();
const label = computed(() => siteLabels[lang]);
</script>

<template>
  <div class="min-h-screen bg-ui-bg text-left text-ui-text">
    <SiteHeader :page="page" :lang="lang" />
    <main class="mx-auto max-w-6xl px-6 pt-12 pb-24 md:pt-20">
      <h1
        class="max-w-[20em] text-[36px] leading-[1.1] font-semibold text-balance text-ui-bright md:text-[52px]"
      >
        {{ title }}
      </h1>
      <p class="mt-5 max-w-[42rem] text-[17px] leading-7 text-pretty text-ui-soft">{{ lead }}</p>
      <slot />
    </main>
    <section class="border-t border-ui-line">
      <div class="mx-auto flex max-w-6xl flex-col items-start gap-6 px-6 py-16">
        <p class="max-w-[36rem] text-[22px] leading-snug text-ui-bright">{{ label.closing }}</p>
        <router-link to="/register" class="ui-btn ui-btn-cta h-12 px-6 text-[15px]">
          {{ label.start }}
        </router-link>
      </div>
    </section>
    <SiteFooter :page="page" :lang="lang" />
  </div>
</template>
