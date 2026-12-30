import { reactive, watch } from 'vue';

const COLLAPSED_KEY = 'attention_collapsed';

/** Browser-local rail setting: whether the rail is folded. */
export const attentionPrefs = reactive({
  collapsed: localStorage.getItem(COLLAPSED_KEY) === '1',
});

watch(
  () => attentionPrefs.collapsed,
  (collapsed) => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  }
);
