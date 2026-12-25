import { expect, test } from 'vitest';
import { gameTitle, pageTitle } from '../../src/shared/lib/page-title';

test('the tab counts down to the next attack and is quiet otherwise', () => {
  expect(gameTitle(null, 0)).toBe("Orion's Frontier");
  expect(gameTitle(252_000, 0)).toBe("⚠ 4:12 Incoming attack · Orion's Frontier");
  expect(pageTitle('Log in')).toBe("Log in · Orion's Frontier");
});
