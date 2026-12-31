import { expect, test } from '@playwright/test';
import { devDb } from './db.js';
import { registerAndFound } from './pilot.js';

test('a ship opens in place with its build button in sight, one at a time', async ({ page }) => {
  const pilot = await registerAndFound(page);
  const panel = page.getByRole('complementary', { name: 'Station details' });
  const ships = panel.getByRole('list', { name: 'Spacecraft' });
  const mole = ships.getByRole('button', { name: /^Mole/ });
  const collector = ships.getByRole('button', { name: /^Collector/ });
  const openFleet = async () => {
    await page
      .getByRole('region', { name: 'Your stations' })
      .getByRole('button', { name: /Current$/ })
      .click();
    await panel.getByRole('button', { name: 'Fleet', exact: true }).click();
  };

  // With nothing else in the fleet the only ship stands open.
  await openFleet();
  await expect(mole).toHaveAttribute('aria-expanded', 'true');

  const sql = devDb();
  try {
    await sql`
      insert into station_spacecrafts (station_id, spacecraft_key, amount)
      select s.id, 'collector', 1
      from stations s join users u on u.id = s.user_id
      where u.username = ${pilot}
      on conflict (station_id, spacecraft_key) do update set amount = 1`;
  } finally {
    await sql.end();
  }
  await page.reload();
  await openFleet();
  await expect(mole).toHaveAttribute('aria-expanded', 'false');

  await collector.click();
  await expect(collector).toHaveAttribute('aria-expanded', 'true');
  await mole.click();
  await expect(mole).toHaveAttribute('aria-expanded', 'true');
  await expect(collector).toHaveAttribute('aria-expanded', 'false');

  const build = panel.getByRole('button', { name: 'Build 1' });
  await expect(build).toBeInViewport({ ratio: 1 });
  await build.click();
  await expect(panel.getByText('1 / 1 slot')).toBeVisible();

  await mole.click();
  await expect(mole).toHaveAttribute('aria-expanded', 'false');
  await expect(build).toBeHidden();
});
