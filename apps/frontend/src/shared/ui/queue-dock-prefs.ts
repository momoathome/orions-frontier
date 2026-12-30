import { reactive, watch } from 'vue';

const OPEN_KEY = 'queue_dock_open';

/** Browser-local setting for every dock: whether the waiting jobs are listed. */
export const queueDockPrefs = reactive({ open: localStorage.getItem(OPEN_KEY) === '1' });

watch(
  () => queueDockPrefs.open,
  (open) => {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  }
);
