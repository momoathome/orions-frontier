<script setup lang="ts">
/** 0 to 1; `changed` fires once the player lets go, for a sample sound. */
const volume = defineModel<number>({ required: true });
const emit = defineEmits<{ changed: [] }>();
function onInput(event: Event) {
  if (event.target instanceof HTMLInputElement) volume.value = Number(event.target.value);
}
</script>

<template>
  <span class="flex shrink-0 items-center gap-3">
    <input
      type="range"
      min="0"
      max="1"
      step="0.05"
      class="w-32 accent-ui-cyan"
      :value="volume"
      @input="onInput"
      @change="emit('changed')"
    />
    <span class="ui-num w-9 text-right text-xs text-ui-muted">{{
      volume === 0 ? 'Off' : `${Math.round(volume * 100)}%`
    }}</span>
  </span>
</template>
