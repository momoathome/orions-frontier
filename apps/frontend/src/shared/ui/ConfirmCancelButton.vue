<script setup lang="ts">
import { ref } from 'vue';

// A running job blocks a slot, so cancelling is easy to reach but asks once before it refunds.
// The question takes a line of its own below the row, which must `flex-wrap`.
const { busy } = defineProps<{ busy?: boolean }>();
const emit = defineEmits<{ confirm: [] }>();
const asking = ref(false);

function confirm() {
  asking.value = false;
  emit('confirm');
}
</script>

<template>
  <span
    v-if="asking"
    class="mt-1 flex w-full flex-col gap-2"
    role="group"
    aria-label="Confirm cancel"
  >
    <span
      class="text-xs text-ui-soft"
      title="Costs return to the station, limited by free storage. Queued levels that need this one are cancelled too."
      >Cancel and refund? Queued levels that need this one go too.</span
    >
    <span class="flex gap-2">
      <button type="button" class="ui-btn h-8 flex-1 px-3 text-xs" @click.stop="asking = false">
        Keep
      </button>
      <button
        type="button"
        class="ui-btn ui-btn-danger h-8 flex-1 px-3 text-xs"
        :disabled="busy"
        @click.stop="confirm"
      >
        Yes, cancel
      </button>
    </span>
  </span>
  <button
    v-else
    type="button"
    class="ui-btn h-8 w-8 px-0 text-xs"
    :aria-label="busy ? 'Cancelling…' : 'Cancel'"
    title="Cancel"
    :disabled="busy"
    @click.stop="asking = true"
  >
    {{ busy ? '…' : '✕' }}
  </button>
</template>
