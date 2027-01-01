import { researchDefinitions, spacecrafts } from '@orions-frontier/game-config';
import { ResearchLaneSchema } from '@orions-frontier/shared';
import { expect, test } from 'vitest';
import { germanResearchEffects } from '../../src/features/site/data-copy';
import {
  buildingEntries,
  defenseEntries,
  researchEntries,
} from '../../src/features/site/data-tables';
import { miningYield } from '../../src/features/site/mining-yields';
import { germanShipTexts, shipGroups } from '../../src/features/site/ship-texts';
import { sitePages } from '../../src/shared/lib/site-pages';

test('every public page exists in both languages with its own texts', () => {
  const keys = new Set(sitePages.map(({ key }) => key));
  for (const key of keys) {
    const langs = sitePages.filter((page) => page.key === key).map(({ lang }) => lang);
    expect(langs.sort()).toEqual(['de', 'en']);
  }
  for (const field of ['path', 'title', 'description'] as const) {
    expect(new Set(sitePages.map((page) => page[field])).size).toBe(sitePages.length);
  }
});

test('the ships page shows every ship once, also in German', () => {
  const shown = shipGroups.flatMap(({ roles }) =>
    spacecrafts.filter(({ role }) => roles.includes(role)).map(({ key }) => key)
  );
  expect(shown.sort()).toEqual(spacecrafts.map(({ key }) => key).sort());
  expect(Object.keys(germanShipTexts).sort()).toEqual(spacecrafts.map(({ key }) => key).sort());
});

test('the data page shows every level the way the game charges it', () => {
  const core = buildingEntries('en').find(({ key }) => key === 'core');
  expect(core?.columns.slice(0, 5)).toEqual([
    'Level',
    'Upgrade time',
    'Carbon',
    'Titanium',
    'Hydrogenium',
  ]);
  expect(core?.rows).toHaveLength(core?.levels ?? 0);
  // Level 1 is free; level 3 costs what the landing page and the game show.
  expect(core?.rows[0]?.slice(0, 5)).toEqual(['1', '0%', '–', '–', '–']);
  expect(core?.rows[2]?.slice(0, 5)).toEqual(['3', '-4%', '740', '500', '–']);

  for (const lang of ['en', 'de'] as const) {
    const research = ResearchLaneSchema.options.flatMap((lane) => researchEntries(lang, lane));
    expect(research).toHaveLength(researchDefinitions.length);
    const entries = [...buildingEntries(lang), ...defenseEntries(lang), ...research];
    for (const { columns, rows } of entries) {
      expect(new Set(columns).size).toBe(columns.length);
      for (const row of rows) expect(row).toHaveLength(columns.length);
    }
  }
});

test('every research effect has a German name', () => {
  const labels = researchDefinitions.flatMap(({ effect }) => (effect ? [effect.label] : []));
  expect(labels.filter((label) => !(label in germanResearchEffects))).toEqual([]);
});

test('the mining page calculates a round trip like the game', () => {
  // Mole: 1,600 away at speed 80 is 15 minutes each way, and 100 cargo at 600 per hour take 10.
  expect(miningYield('mole', 1_600)).toEqual({ minutes: 40, perHour: 150 });
});
