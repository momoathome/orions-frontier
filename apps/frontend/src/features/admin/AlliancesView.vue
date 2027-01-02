<script setup lang="ts">
import type { AllianceSummary } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import { alliancePath } from './players-query.js';

// known-limit: lists every alliance, like the list in the game; page both once there are hundreds.
const list = useLoader(
  () => null,
  () => apiClient.get<AllianceSummary[]>('/alliances')
);
</script>

<template>
  <h1 class="text-xl font-semibold text-ui-bright">Alliances</h1>
  <p class="text-[13px] text-ui-muted">
    As of now, by tag. An alliance opens its members and what you can change.
  </p>
  <LoadPanel v-slot="{ data }" :loader="list">
    <p v-if="data.length === 0" class="ui-card text-ui-muted">No alliances yet.</p>
    <div v-else class="ui-card">
      <table class="w-full border-collapse text-left text-[13px]">
        <thead class="text-xs text-ui-muted">
          <tr>
            <th class="pb-1 pr-6 font-normal" scope="col">Tag</th>
            <th class="w-full pb-1 pr-6 font-normal" scope="col">Name</th>
            <th class="pb-1 text-right font-normal" scope="col">Members</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="alliance in data" :key="alliance.id" class="border-t border-ui-line">
            <td class="whitespace-nowrap py-1.5 pr-6">[{{ alliance.tag }}]</td>
            <th class="py-1.5 pr-6 font-semibold wrap-anywhere" scope="row">
              <router-link :to="alliancePath(alliance.id)" class="text-ui-cyan hover:underline">{{
                alliance.name
              }}</router-link>
            </th>
            <td class="ui-num whitespace-nowrap py-1.5 text-right">
              <span v-if="alliance.bots" class="text-ui-muted">Bots</span>
              {{ alliance.memberCount }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadPanel>
</template>
