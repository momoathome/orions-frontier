<script setup lang="ts">
import { computed } from 'vue';
import ShipSilhouette from '../../shared/ui/ShipSilhouette.vue';
import { formatAmount } from '../../shared/lib/format';
import PowerIcon from './PowerIcon.vue';
import { hideBrokenImage } from '../fleet/index.js';

export interface BattleShip {
  key: string;
  name: string;
  image: string | null;
  amount: number;
  /** Attack or defense of all ships of this type together. */
  power: number;
  /** Null: losses nobody reported. */
  lost: number | null;
  survivors: number | null;
  survivedPercent: number;
}

/** One side of a combat report: who fought, what is left, and every ship type as a small picture. */
const { stat } = defineProps<{
  label: string;
  /** "You" or "Ally" on the own side. */
  badge: string | null;
  name: string;
  place: string;
  /** What counted for this side in the battle. */
  stat: 'Attack' | 'Defense';
  /** All ships and the station; null while nobody reported them. */
  power: number | null;
  /** The ships' values are those without research, as the report does not say more. */
  baseValues: boolean;
  ships: BattleShip[];
  total: number;
  lostText: string;
  survivedPercent: number;
  defense: number | null;
  note: string | null;
}>();

const formatPower = (power: number) =>
  power.toLocaleString('en-US', { maximumFractionDigits: power < 100 ? 1 : 0 });
const statColor = computed(() => (stat === 'Attack' ? 'text-rose-300' : 'text-ui-cyan'));
</script>

<template>
  <section
    class="flex min-w-0 flex-col gap-3 rounded-lg border bg-ui-card p-3.5 low:gap-2 low:p-2.5"
    :class="badge ? 'border-ui-cyan/40' : 'border-ui-line'"
    :aria-label="label"
  >
    <div class="min-w-0">
      <h3 class="ui-label flex items-center gap-2">
        {{ label }}
        <span
          v-if="badge"
          class="rounded border border-ui-cyan/40 bg-ui-cyan/10 px-1.5 text-[11px] tracking-normal text-ui-cyan normal-case"
          >{{ badge }}</span
        >
      </h3>
      <p class="truncate text-base font-semibold text-ui-bright" :title="name">{{ name }}</p>
      <p class="truncate text-xs text-ui-muted" :title="place">{{ place }}</p>
    </div>

    <dl v-if="power !== null" class="figures">
      <div>
        <dt>{{ stat }}</dt>
        <dd :class="statColor">{{ formatPower(power) }}</dd>
      </div>
      <template v-if="ships.length > 0">
        <div>
          <dt>Ships</dt>
          <dd class="text-ui-bright">{{ total.toLocaleString('en-US') }}</dd>
        </div>
        <div>
          <dt>Lost</dt>
          <dd :class="lostText === '0' ? 'text-ui-bright' : 'text-ui-red'">{{ lostText }}</dd>
        </div>
      </template>
    </dl>

    <div
      v-if="ships.length > 0"
      class="h-1.5 shrink-0 overflow-hidden rounded-full bg-ui-red/50"
      aria-hidden="true"
    >
      <div class="h-full rounded-full bg-ui-green" :style="{ width: `${survivedPercent}%` }" />
    </div>

    <ul v-if="ships.length > 0 || defense" class="ships" :class="{ few: ships.length < 4 }">
      <li
        v-for="ship in ships"
        :key="ship.key"
        class="ship"
        :class="{ 'border-ui-red/40': ship.survivors === 0 }"
      >
        <img
          v-if="ship.image"
          :src="ship.image"
          alt=""
          class="absolute inset-0 h-full w-full object-cover opacity-70"
          :class="{ grayscale: ship.survivors === 0 }"
          @error="hideBrokenImage"
        />
        <div
          class="absolute inset-0 bg-linear-to-t from-ui-panel/95 via-ui-panel/65 to-ui-panel/35"
        />
        <span
          class="relative flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-ui-bright text-shadow-[0_1px_3px_#000]"
        >
          <ShipSilhouette :ship-key="ship.key" class="shrink-0 text-ui-soft" />
          <span class="truncate" :title="ship.name">{{ ship.name }}</span>
        </span>
        <span class="ui-num relative flex items-baseline gap-1.5 text-[13px] text-ui-soft">
          <span class="text-ui-bright">{{ ship.amount.toLocaleString('en-US') }}</span>
          <template v-if="ship.lost !== 0">
            <span class="text-ui-muted" aria-label="becomes">→</span>
            <span class="text-ui-red">{{ ship.survivors?.toLocaleString('en-US') ?? '?' }}</span>
          </template>
          <span
            class="ml-auto flex items-center gap-1 text-xs"
            :class="statColor"
            :title="`${stat} ${formatPower(ship.power)}, ${formatPower(ship.power / ship.amount)} per ship`"
          >
            <PowerIcon :stat="stat" />
            <span class="sr-only">{{ stat }}</span>
            {{ ship.power < 1000 ? formatPower(ship.power) : formatAmount(ship.power) }}
          </span>
        </span>
        <div class="absolute inset-x-0 bottom-0 h-1 bg-ui-red/60" aria-hidden="true">
          <div class="h-full bg-ui-green" :style="{ width: `${ship.survivedPercent}%` }" />
        </div>
      </li>
      <!-- The station fights along but is never lost, so it has no bar. -->
      <li v-if="defense" class="ship">
        <span class="text-[13px] font-semibold text-ui-bright">Station defense</span>
        <span class="ui-num flex items-center justify-end gap-1 text-xs" :class="statColor">
          <PowerIcon :stat="stat" />
          {{ defense < 1000 ? formatPower(defense) : formatAmount(defense) }}
        </span>
      </li>
    </ul>
    <p v-if="note" class="text-[13px] text-ui-muted">{{ note }}</p>
    <p v-if="baseValues && ships.length > 0" class="text-xs text-ui-muted">
      Ship values without research bonuses.
    </p>
  </section>
</template>

<style scoped>
.figures {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: 12px;
}
.figures dt {
  font-size: 12px;
  color: var(--color-ui-muted);
}
.figures dd {
  font-family: var(--font-mono);
  font-size: 18px;
  line-height: 1.25;
}
.ships {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 165px), 1fr));
  grid-auto-rows: 64px;
  gap: 8px;
}
/* A small fleet gets large pictures instead of empty space. */
.ships.few {
  grid-template-columns: minmax(0, 1fr);
  grid-auto-rows: 84px;
}
.ship {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
  border-width: 1px;
  border-radius: 8px;
  background: var(--color-ui-bg);
  padding: 6px 10px 9px;
}
.ship:not([class*='border-ui-red']) {
  border-color: var(--color-ui-line-strong);
}
@media (max-height: 720px) {
  .figures > div {
    display: flex;
    align-items: baseline;
    gap: 6px;
  }
  .figures dd {
    font-size: 15px;
  }
  .ships {
    grid-auto-rows: 54px;
    gap: 6px;
  }
  .ship {
    padding-block: 3px 6px;
  }
}
</style>
