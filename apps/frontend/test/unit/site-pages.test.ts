import { spacecrafts } from '@orions-frontier/game-config';
import { expect, test } from 'vitest';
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
