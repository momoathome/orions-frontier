import { expect, type Page } from '@playwright/test';

/** Registers a fresh pilot in the dev database and founds a station; returns the pilot name. */
export async function registerAndFound(page: Page): Promise<string> {
  const pilot = `e2e-${Date.now().toString(36)}`;
  await page.goto('/register');
  await page.getByLabel('Pilot name').fill(pilot);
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
