<script setup lang="ts">
import type { AdminOwner } from '@orions-frontier/shared';
import { playerPath } from './players-query.js';

// Bots have no page and are marked as one instead.
const { owner } = defineProps<{ owner: AdminOwner }>();
</script>

<template>
  <span v-if="owner.role === 'bot'">{{ owner.name }} (bot)</span>
  <router-link v-else :to="playerPath(owner.id)" class="text-ui-cyan hover:underline">{{
    owner.name
  }}</router-link>
</template>
