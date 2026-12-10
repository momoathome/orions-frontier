import { reactive, watch } from 'vue';

export const HORIZONS = [1, 4, 12, 24] as const;

const HORIZON_KEY = 'attention_horizon_hours';
const COLLAPSED_KEY = 'attention_collapsed';
const stored = Number(localStorage.getItem(HORIZON_KEY));

/** Browser-local rail settings: how far "Coming up" looks ahead, and whether the rail is folded. */
export const attentionPrefs = reactive({
  horizon: HORIZONS.find((h) => h === stored) ?? 4,
  collapsed: localStorage.getItem(COLLAPSED_KEY) === '1',
});

watch(
  () => attentionPrefs.horizon,
  (hours) => {
    localStorage.setItem(HORIZON_KEY, String(hours));
  }
);
watch(
  () => attentionPrefs.collapsed,
  (collapsed) => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  }
);
