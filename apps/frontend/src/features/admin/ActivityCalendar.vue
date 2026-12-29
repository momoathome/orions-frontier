<script setup lang="ts">
import { computed } from 'vue';
import type { AdminPlayerProgress } from '@orions-frontier/shared';
import { calendarDays, type CalendarDayState } from './calendar.js';
import { PLAYERS_COLOR } from './chart.js';
import { formatDate, formatDay } from './format.js';

const { progress } = defineProps<{ progress: AdminPlayerProgress }>();

// One column per week from Monday. Active days are filled and bold, uncounted ones have no number.
const STATES: Record<
  CalendarDayState,
  { label: string; style: string; fill?: { backgroundColor: string } }
> = {
  active: {
    label: 'active',
    style: 'border-transparent font-bold text-ui-bg',
    fill: { backgroundColor: PLAYERS_COLOR },
  },
  inactive: { label: 'not active', style: 'border-ui-line-strong text-ui-muted' },
  uncounted: { label: 'not counted', style: 'border-dashed border-ui-line text-ui-dim' },
};
const LEGEND = [
  { ...STATES.active, sample: '1', text: 'Active' },
  { ...STATES.inactive, sample: '1', text: 'Not active' },
  { ...STATES.uncounted, sample: '·', text: 'Before the signup or before counting began' },
];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const weeks = computed(() => {
  const days = calendarDays(progress).map(({ day, state }) => ({
    day,
    weekday: (new Date(day).getUTCDay() + 6) % 7,
    text: state === 'uncounted' ? '·' : String(Number(day.slice(8))),
    title: `${formatDate(day)}: ${STATES[state].label}`,
    style: STATES[state].style,
    fill: STATES[state].fill,
  }));
  const start = days[0]?.weekday ?? 0;
  return Array.from({ length: Math.ceil((days.length + start) / 7) }, (_, week) => {
    const cells = WEEKDAYS.map((_name, weekday) => days[week * 7 + weekday - start] ?? null);
    const first = cells.find((cell) => cell !== null);
    return { key: week, label: first ? formatDay(first.day) : '', cells };
  });
});
</script>

<template>
  <div class="flex flex-col gap-3">
    <table class="border-separate border-spacing-1 self-start text-center text-xs">
      <thead class="text-[11px] text-ui-muted">
        <tr>
          <th class="pr-2 text-left font-normal" scope="col">Week from</th>
          <th v-for="week in weeks" :key="week.key" class="w-12 font-normal" scope="col">
            {{ week.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(name, weekday) in WEEKDAYS" :key="name">
          <th class="pr-2 text-left font-normal text-ui-muted" scope="row">{{ name }}</th>
          <td v-for="week in weeks" :key="week.key">
            <span
              v-if="week.cells[weekday]"
              class="ui-num block h-6 rounded border leading-[22px]"
              :class="week.cells[weekday].style"
              :style="week.cells[weekday].fill"
              :title="week.cells[weekday].title"
              :aria-label="week.cells[weekday].title"
              role="img"
              >{{ week.cells[weekday].text }}</span
            >
          </td>
        </tr>
      </tbody>
    </table>
    <ul class="flex flex-wrap gap-5 text-[13px] text-ui-muted">
      <li v-for="item in LEGEND" :key="item.label" class="flex items-center gap-2">
        <span
          class="ui-num block h-6 w-8 rounded border text-center text-xs leading-[22px]"
          :class="item.style"
          :style="item.fill"
          aria-hidden="true"
          >{{ item.sample }}</span
        >
        {{ item.text }}
      </li>
    </ul>
  </div>
</template>
