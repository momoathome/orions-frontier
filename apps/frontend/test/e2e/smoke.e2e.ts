import { expect, test } from '@playwright/test';
import { registerAndFound } from './pilot.js';

// Creates a fresh account in the dev database on every run.
test('a new pilot registers, founds a station, sees the map and logs out', async ({ page }) => {
  await registerAndFound(page);
  await expect(page.getByRole('button', { name: /Logbook/ })).toBeVisible();

  await page.getByLabel('Account').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).not.toHaveURL(/\/map$/);
});
