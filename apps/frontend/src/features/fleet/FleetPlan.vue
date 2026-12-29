<script setup lang="ts">
import { computed } from 'vue';

/**
 * Body of a window that picks ships: the ships on the left, what the choice leads to on the right.
 * Lies above the ships in an upright window. Needs a `flush` window, see `planWindow`.
 */
const { label, types, picked } = defineProps<{
  label: string;
  /** Number of ship types on offer. */
  types: number;
  /** At least one ship is chosen. */
  picked: boolean;
}>();
defineEmits<{ all: []; clear: [] }>();
defineSlots<{
  /** One ShipPickCard per ship type. */
  default(): unknown;
  /** Target, times and forecast; `data-verdict` marks the box that stands beside the rest. */
  aside(): unknown;
}>();
// Four make a square; every other number fills rows of up to three.
const columns = computed(() => (types === 4 ? 2 : Math.min(types, 3)));
</script>

<template>
  <div class="plan">
    <section class="deck" :aria-label="label">
      <div class="flex min-h-8 items-center gap-2">
        <h3 class="mr-auto font-semibold text-ui-soft">{{ label }}</h3>
        <button
          type="button"
          class="ui-btn h-8 px-3 text-[13px]"
          :disabled="!picked"
          @click="$emit('clear')"
        >
          Clear
        </button>
        <button type="button" class="ui-btn h-8 px-3 text-[13px]" @click="$emit('all')">
          Select all
        </button>
      </div>
      <ul class="cards" :style="{ '--columns': columns }">
        <slot />
      </ul>
    </section>
    <aside class="outlook"><slot name="aside" /></aside>
  </div>
</template>

<style scoped>
.plan {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr) 360px;
}
.deck {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 20px 16px;
}
.cards {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  grid-auto-rows: minmax(7.75rem, 1fr);
  gap: 12px;
  /* Room for the glow of a chosen card. */
  margin: -4px;
  padding: 4px;
  overflow-y: auto;
}
.outlook {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 20px;
  overflow-y: auto;
  border-left: 1px solid var(--color-ui-line);
  background: color-mix(in srgb, var(--color-ui-card) 55%, transparent);
}
@media (max-height: 720px) {
  .deck {
    gap: 8px;
    padding-block: 10px;
  }
  .cards {
    gap: 8px;
  }
  .outlook {
    gap: 10px;
    padding-block: 10px;
  }
}
@container window (max-width: 1100px) {
  .plan {
    grid-template-columns: minmax(0, 1fr) 300px;
  }
  .deck,
  .outlook {
    padding-inline: 14px;
  }
  .outlook {
    gap: 10px;
    padding-block: 12px;
  }
}
/* Tablet upright. */
@container window (max-width: 860px) {
  .plan {
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
  }
  .outlook {
    order: -1;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-content: start;
    column-gap: 24px;
    border-left: 0;
    border-bottom: 1px solid var(--color-ui-line);
  }
  .outlook:has(> :deep([data-verdict])) > :deep(*) {
    grid-column: 1;
  }
  .outlook > :deep([data-verdict]) {
    grid-area: 1 / 2 / span 5;
    align-self: start;
  }
}
/* Phones: everything below each other in one scroll area. */
@container window (max-width: 600px) {
  .plan {
    display: block;
    overflow-y: auto;
  }
  .outlook {
    display: flex;
  }
  .cards {
    grid-template-columns: minmax(0, 1fr);
    overflow: visible;
  }
}
</style>
