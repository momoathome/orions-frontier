<script setup lang="ts">
import { computed } from 'vue';
import type { AdminPeriod, AdminVisitors, VisitLang, VisitPage } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import BarChart from './BarChart.vue';
import { NEUTRAL_COLOR, type BarRow } from './chart.js';
import { formatCount, formatDate, formatDay, formatPercent, formatShare } from './format.js';

const { visitors, days } = defineProps<{ visitors: AdminVisitors; days: AdminPeriod }>();

const PAGE_LABEL: Record<VisitPage, string> = {
  home: 'Front page',
  guide: 'Guide',
  mining: 'Mining',
  ships: 'Ships',
  data: 'Game data',
  compare: 'Comparison',
  register: 'Sign up',
};
const LANG_LABEL: Record<VisitLang, string> = { en: 'English', de: 'German' };
const SERIES = [{ label: 'Visits', color: NEUTRAL_COLOR }];
const EXTRA_HEADS = ['Share'];

const since = computed(() =>
  visitors.firstCountedDay
    ? `Counted since ${formatDate(visitors.firstCountedDay)}; only full days after it are shown.`
    : 'No visit has been counted yet.'
);
const figures = computed(() => {
  const { counted } = visitors;
  if (!counted) {
    return ['Visits', 'Signups', 'Share'].map((label) => ({ label, value: '–' }));
  }
  const { visits, signups } = counted;
  return [
    { label: 'Visits', value: formatCount(visits) },
    { label: 'Signups on these days', value: formatCount(signups) },
    // More signups than visits: some came without being counted, so a share would be nonsense.
    ...(signups <= visits
      ? [{ label: 'Signups per visit', value: formatShare(signups, visits) }]
      : []),
  ];
});
const range = computed(() =>
  visitors.counted
    ? `${formatDay(visitors.counted.from)} to ${formatDay(visitors.counted.to)}`
    : `the last ${days} days`
);
const rows = computed(() => {
  const { counted } = visitors;
  return (counted?.pages ?? []).map(({ page, lang, visits }): BarRow => ({
    key: `${page}-${lang}`,
    label: page === 'register' ? PAGE_LABEL[page] : `${PAGE_LABEL[page]}, ${LANG_LABEL[lang]}`,
    values: [visits],
    extras: [counted ? formatPercent(visits / counted.visits) : ''],
  }));
});
</script>

<template>
  <AdminBlock
    title="Visitors"
    :note="`Public pages, ${range}. Visits, not people: every page load without a login counts, by the page it starts on. Signups cannot be assigned to a page.`"
  >
    <dl class="flex flex-wrap gap-x-8 gap-y-2">
      <div v-for="figure in figures" :key="figure.label">
        <dt class="text-xs text-ui-muted">{{ figure.label }}</dt>
        <dd class="ui-num text-lg text-ui-bright">{{ figure.value }}</dd>
      </div>
    </dl>
    <BarChart
      v-if="rows.length > 0"
      :rows="rows"
      :series="SERIES"
      label-head="First page"
      :extra-heads="EXTRA_HEADS"
    />
    <p v-if="!visitors.counted" class="text-[13px] text-ui-muted">{{ since }}</p>
  </AdminBlock>
</template>
