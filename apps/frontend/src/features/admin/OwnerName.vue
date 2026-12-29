<script setup lang="ts">
import type { AdminOwner } from '@orions-frontier/shared';
import { playerPath } from './players-query.js';

// Only players have a page; a bot or an admin is marked as one instead.
const { owner } = defineProps<{ owner: AdminOwner }>();
</script>

<template>
  <router-link
    v-if="owner.role === 'player'"
    :to="playerPath(owner.id)"
    class="text-ui-cyan hover:underline"
    >{{ owner.name }}</router-link
  >
  <span v-else>{{ owner.name }} ({{ owner.role }})</span>
</template>
