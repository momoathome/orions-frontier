<script setup lang="ts">
import { computed } from 'vue';
import { spacecrafts, type SpacecraftSeedDefinition } from '@orions-frontier/game-config';
import { formatBuildTime } from '../../shared/lib/format.js';
import { sitePage, type SiteLang } from '../../shared/lib/site-pages.js';
import CostList from '../../shared/ui/CostList.vue';
import { numberFormat, requirementText } from './data-tables.js';
import { siteLabels } from './labels.js';
import SiteLayout from './SiteLayout.vue';
import { germanShipTexts, shipGroups } from './ship-texts.js';

const { lang } = defineProps<{ lang: SiteLang }>();

const texts = {
  en: {
    title: `All ${spacecrafts.length} ships, with the numbers the game uses`,
    lead: 'These are the base values without research. They come straight from the game, so this page changes whenever the balancing does.',
    attack: 'Attack',
    defense: 'Defense',
    cargo: 'Cargo',
    speed: 'Speed',
    crew: 'Crew',
    mining: 'Mining/h',
    build: 'Build time',
    guide: 'How ships are used is in the guide.',
  },
  de: {
    title: `Alle ${spacecrafts.length} Schiffe mit den Werten aus dem Spiel`,
    lead: 'Das sind die Grundwerte ohne Forschung. Sie kommen direkt aus dem Spiel, also ändert sich diese Seite mit jedem Balancing.',
    attack: 'Angriff',
    defense: 'Verteidigung',
    cargo: 'Fracht',
    speed: 'Tempo',
    crew: 'Crew',
    mining: 'Abbau/h',
    build: 'Bauzeit',
    guide: 'Wie du die Schiffe einsetzt, steht in der Anleitung.',
  },
};
const copy = computed(() => texts[lang]);

const number = (value: number) => numberFormat(lang)(value);
const stats = (ship: SpacecraftSeedDefinition) => [
  [copy.value.attack, number(ship.attack)],
  [copy.value.defense, number(ship.defense)],
  [copy.value.cargo, number(ship.cargo)],
  [copy.value.speed, number(ship.speed)],
  [copy.value.crew, number(ship.crew)],
  ...(ship.miningRate > 0 ? [[copy.value.mining, number(ship.miningRate)]] : []),
  [copy.value.build, formatBuildTime(ship.buildTime)],
];
const groups = shipGroups.map((group) => ({
  ...group,
  ships: spacecrafts.filter((ship) => group.roles.includes(ship.role)),
}));
</script>

<template>
  <SiteLayout page="ships" :lang="lang" :title="copy.title" :lead="copy.lead">
    <section v-for="group in groups" :id="group.id" :key="group.id" class="mt-20">
      <h2 class="text-[28px] leading-tight font-medium text-ui-bright">{{ group.title[lang] }}</h2>
      <p class="mt-3 max-w-[42rem] text-[15px] text-pretty text-ui-soft">{{ group.text[lang] }}</p>
      <ul class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <li
          v-for="ship in group.ships"
          :key="ship.key"
          class="ui-card gap-0 overflow-hidden rounded-xl p-0"
        >
          <img
            :src="ship.image"
            :alt="`${ship.name}: ${lang === 'de' ? germanShipTexts[ship.key] : ship.description}`"
            loading="lazy"
            class="aspect-[16/10] w-full object-cover"
          />
          <div class="flex flex-1 flex-col gap-4 p-5">
            <div>
              <h3 class="text-lg font-medium text-ui-bright">{{ ship.name }}</h3>
              <p class="mt-1 text-[15px] text-ui-soft">
                {{ lang === 'de' ? germanShipTexts[ship.key] : ship.description }}
              </p>
            </div>
            <p class="text-sm text-ui-muted">
              {{ siteLabels[lang].requires }}: {{ requirementText(ship.requirements) }}
            </p>
            <dl class="mt-auto grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
              <div v-for="[name, value] in stats(ship)" :key="name" class="flex justify-between">
                <dt class="text-ui-muted">{{ name }}</dt>
                <dd class="ui-num">{{ value }}</dd>
              </div>
            </dl>
            <CostList :costs="ship.costs" />
          </div>
        </li>
      </ul>
    </section>
    <p class="mt-16 text-[15px]">
      <router-link
        :to="sitePage('guide', lang).path"
        class="text-ui-cyan underline underline-offset-4 hover:text-ui-bright"
      >
        {{ copy.guide }}
      </router-link>
    </p>
  </SiteLayout>
</template>
