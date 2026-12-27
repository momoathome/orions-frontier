<script setup lang="ts">
import AuthShell from './AuthShell.vue';
</script>

<template>
  <AuthShell
    title="Nothing on the scanner"
    lead="There is no page at this address."
    art="emptyScan"
  >
    <!-- Players land on the map, guests on the front page. -->
    <router-link to="/" class="ui-btn ui-btn-cta h-11 w-full text-[15px]">
      Back to the Belt
    </router-link>
  </AuthShell>
</template>
