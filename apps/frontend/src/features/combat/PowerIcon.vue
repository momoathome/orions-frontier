<script setup lang="ts">
/** A sword for attack, a shield for defense, beside a combat value. */
defineProps<{ stat: 'Attack' | 'Defense' }>();
</script>

<template>
  <svg
    class="size-3 shrink-0"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    stroke-width="1.2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      v-if="stat === 'Attack'"
      d="M11 1 5.2 6.8M11 1v2.4L6.4 8M11 1H8.6L4 5.6M3 5.5 6.5 9M4.4 7.6 1.2 10.8"
    />
    <path v-else d="M6 1.2 10.3 2.7v3.1c0 2.4-1.7 4.1-4.3 5-2.6-.9-4.3-2.6-4.3-5V2.7Z" />
  </svg>
</template>
