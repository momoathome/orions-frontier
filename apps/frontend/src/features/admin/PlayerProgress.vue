<script setup lang="ts">
import { computed } from 'vue';
import { ACHIEVEMENTS, achievementTitle } from '@orions-frontier/game-config';
import type { AdminPlayerProgress } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActivityCalendar from './ActivityCalendar.vue';
import AdminBlock from './AdminBlock.vue';
import { formatDateTime, missionLabel } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';

const { playerId } = defineProps<{ playerId: string }>();
const progress = useLoader(
  () => playerId,
  (id) => apiClient.get<AdminPlayerProgress>(`/admin/players/${id}/progress`)
);

const MISSION_STATES: Record<
  AdminPlayerProgress['missions'][number]['state'],
  { label: string; style: string }
> = {
  open: { label: '○ Open', style: 'text-ui-muted' },
  done: { label: '✓ Done', style: 'text-ui-green' },
  skipped: { label: '» Skipped', style: 'text-ui-amber' },
  unknown: { label: '? Done or skipped', style: 'text-ui-soft' },
};
const missions = computed(() =>
  (progress.state.data?.missions ?? []).map(({ key, state, claimedAt }) => ({
    key,
    title: missionLabel(key),
    state: MISSION_STATES[state],
    time: claimedAt ? formatDateTime(claimedAt) : '–',
  }))
);
const achievements = computed(() =>
  (progress.state.data?.achievements ?? []).map(({ key, tier, unlockedAt }) => {
    const definition = ACHIEVEMENTS.find((achievement) => achievement.key === key);
    return {
      id: `${key}-${tier}`,
      title: definition ? achievementTitle(definition, tier) : key,
      time: formatDateTime(unlockedAt),
    };
  })
);
</script>

<template>
  <LoadPanel v-slot="{ data }" :loader="progress">
    <div class="flex flex-col gap-4">
      <AdminBlock :title="`${data.activeDays.length} active days in the last 90`" note="In UTC.">
        <ActivityCalendar :progress="data" />
      </AdminBlock>
      <div class="grid grid-cols-2 items-start gap-4">
        <AdminBlock title="Beginner missions">
          <table class="w-full border-collapse text-left text-[13px]">
            <tbody>
              <tr
                v-for="mission in missions"
                :key="mission.key"
                class="border-ui-line not-first:border-t"
              >
                <th class="py-1.5 pr-3 font-normal" scope="row">{{ mission.title }}</th>
                <td class="whitespace-nowrap py-1.5 pr-3" :class="mission.state.style">
                  {{ mission.state.label }}
                </td>
                <td class="whitespace-nowrap py-1.5 text-right text-ui-soft">{{ mission.time }}</td>
              </tr>
            </tbody>
          </table>
        </AdminBlock>
        <AdminBlock :title="`Achievements (${achievements.length})`">
          <p v-if="achievements.length === 0" class="text-ui-muted">None unlocked yet.</p>
          <table v-else class="w-full border-collapse text-left text-[13px]">
            <tbody>
              <tr
                v-for="achievement in achievements"
                :key="achievement.id"
                class="border-ui-line not-first:border-t"
              >
                <th class="py-1.5 pr-3 font-normal" scope="row">{{ achievement.title }}</th>
                <td class="whitespace-nowrap py-1.5 text-right text-ui-soft">
                  {{ achievement.time }}
                </td>
              </tr>
            </tbody>
          </table>
        </AdminBlock>
      </div>
    </div>
  </LoadPanel>
</template>
