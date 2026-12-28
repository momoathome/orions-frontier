import { expect, type Locator, type Page } from '@playwright/test';

/** Registers a fresh pilot in the dev database and founds a station; returns the pilot name. */
export async function registerAndFound(page: Page): Promise<string> {
  const pilot = `e2e-${Date.now().toString(36)}`;
  await page.goto('/register');
  await page.getByLabel('Commander name').fill(pilot);
  await page.getByLabel('Email').fill(`${pilot}@example.test`);
  await page.getByLabel('Password').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/map$/);
  await page.getByRole('textbox', { name: 'Station name' }).fill(`${pilot} Station`);
  await expect(page.getByRole('button', { name: 'Start here' })).toBeEnabled();
  await page.getByRole('button', { name: 'Start here' }).click();
  await expect(page.locator('canvas')).toBeVisible({ timeout: 15_000 });
  return pilot;
}

// Matches START_REACH in src/features/map/world/constants.ts.
const START_REACH = 700;

/** Page position of a point right of the station, on a map that just opened centred on it. */
export async function besideStation(canvas: Locator, offset: number) {
  const box = await canvas.boundingBox();
  if (!box) throw new Error('The map canvas has no size');
  const zoom = Math.min(box.width, box.height) / (2 * START_REACH);
  return { x: box.x + box.width / 2 + offset * zoom, y: box.y + box.height / 2 };
}
