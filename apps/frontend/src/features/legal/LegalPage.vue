<script setup lang="ts">
import LegalLinks from './LegalLinks.vue';

defineProps<{ title: string; note: string }>();
defineSlots<{ default(): unknown }>();
</script>

<template>
  <div class="min-h-screen bg-ui-bg text-left text-ui-text">
    <div class="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-10">
      <header class="flex items-center justify-between">
        <router-link to="/" class="text-sm text-ui-soft hover:text-ui-bright"
          >← Orion's Frontier</router-link
        >
        <LegalLinks />
      </header>
      <main>
        <p class="text-sm text-ui-muted" lang="en">{{ note }}</p>
        <article
          lang="de"
          class="mt-6 flex flex-col gap-4 text-[15px] leading-relaxed text-ui-soft [&_a]:underline [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-medium [&_h2]:text-ui-bright [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5"
        >
          <h1 class="text-[28px] leading-tight font-medium text-ui-bright sm:text-[32px]">
            {{ title }}
          </h1>
          <slot />
        </article>
      </main>
    </div>
  </div>
</template>
