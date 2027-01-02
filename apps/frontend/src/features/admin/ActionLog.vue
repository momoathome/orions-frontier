<script setup lang="ts">
import { computed } from 'vue';
import {
  entriesOf,
  type AdminActionEntry,
  type AdminChange,
  type AdminGrant,
} from '@orions-frontier/shared';
import { resourceName } from '../../shared/lib/resources.js';
import { flightLabel, formatCount, formatDateTime, typeLabel } from './format.js';
import { shipName } from './names.js';
import OwnerName from './OwnerName.vue';
import { alliancePath } from './players-query.js';

/** What admins did to an account, to an alliance, or to anything. */
const { actions, of } = defineProps<{
  /** Newest first. */
  actions: readonly AdminActionEntry[];
  /** Whose page it is on, which needs no mention in every row. */
  of: 'player' | 'alliance' | 'all';
}>();

const ENTRY_LABEL: Record<AdminActionEntry['action'], string> = {
  lock: 'Locked',
  unlock: 'Unlocked',
  password_link: 'Password link',
  rename: 'Renamed',
  rename_station: 'Station renamed',
  move_station: 'Station moved',
  grant: 'Given',
  retry_flight: 'Flight tried again',
  flight_home: 'Flight brought home',
  rename_alliance: 'Alliance renamed',
  set_description: 'Alliance description changed',
  add_member: 'Added to alliance',
  remove_member: 'Removed from alliance',
  set_founder: 'Made founder',
  disband_alliance: 'Alliance disbanded',
  bot_settings: 'Arrival of bots changed',
  add_bots: 'Bots added',
  bot_strength: 'Strength of bot changed',
  bot_profile: 'Profile of bot changed',
  remove_bot: 'Bot removed',
};
const grantText = ({ resources, ships }: AdminGrant) =>
  [
    ...entriesOf(resources).map(([key, amount]) => `${formatCount(amount)} ${resourceName(key)}`),
    ...ships.map(
      ({ spacecraftKey, amount }) => `${formatCount(amount)}× ${shipName(spacecraftKey)}`
    ),
  ].join(', ');
/** "Interval minutes: 720 → 360", without an old value "Bots: 12". */
const changeText = (change: AdminChange) =>
  change
    .map(({ field, from, to }) => {
      const shown = [from, to].filter((value) => value !== null).map((value) => valueText(value));
      return `${typeLabel(field)}: ${shown.join(' → ')}`;
    })
    .join(', ');
const valueText = (value: string | number | boolean) =>
  typeof value === 'boolean' ? (value ? 'on' : 'off') : typeLabel(String(value));
const entries = computed(() =>
  actions.map((entry) => ({
    ...entry,
    label: ENTRY_LABEL[entry.action],
    player: of === 'player' ? null : entry.player,
    about: of === 'alliance' ? null : (entry.station ?? entry.alliance),
    to: of === 'all' && entry.allianceId ? alliancePath(entry.allianceId) : null,
    detail: entry.flight
      ? `${flightLabel(entry.flight)} flight`
      : entry.granted
        ? grantText(entry.granted)
        : entry.change
          ? changeText(entry.change)
          : entry.previousPosition
            ? `was at ${entry.previousPosition.x}, ${entry.previousPosition.y}`
            : entry.previousName && `was ${entry.previousName}`,
    time: formatDateTime(entry.createdAt),
  }))
);
const withReasons = computed(() => actions.some((entry) => entry.reason !== null));
</script>

<template>
  <h3 v-if="of !== 'all'" class="text-xs text-ui-muted">Log, newest first</h3>
  <p v-if="entries.length === 0" class="text-ui-muted">No actions so far.</p>
  <table v-else class="w-full border-collapse text-left text-[13px]">
    <thead class="text-xs text-ui-muted">
      <tr>
        <th class="pb-1 pr-6 font-normal" scope="col">Time</th>
        <th class="pb-1 pr-6 font-normal" scope="col">Action</th>
        <th v-if="withReasons" class="pb-1 pr-6 font-normal" scope="col">Reason</th>
        <th class="pb-1 font-normal" scope="col">Admin</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="entry in entries" :key="entry.id" class="border-t border-ui-line align-baseline">
        <td class="whitespace-nowrap py-1.5 pr-6 text-ui-soft">{{ entry.time }}</td>
        <td class="py-1.5 pr-6">
          <div class="w-64 wrap-anywhere">
            {{ entry.label }}
            <span v-if="entry.player" class="block"><OwnerName :owner="entry.player" /></span>
            <router-link
              v-if="entry.to"
              :to="entry.to"
              class="block text-ui-cyan hover:underline"
              >{{ entry.about }}</router-link
            >
            <span v-else-if="entry.about" class="block">{{ entry.about }}</span>
            <span v-if="entry.detail" class="block text-ui-muted">{{ entry.detail }}</span>
          </div>
        </td>
        <td v-if="withReasons" class="w-full whitespace-pre-wrap py-1.5 pr-6 wrap-anywhere">
          {{ entry.reason }}
        </td>
        <td class="py-1.5">
          <div class="w-32 wrap-anywhere">{{ entry.admin }}</div>
        </td>
      </tr>
    </tbody>
  </table>
</template>
