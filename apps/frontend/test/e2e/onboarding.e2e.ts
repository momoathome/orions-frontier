import { expect, test } from '@playwright/test';
import { devDb } from './db.js';
import { besideStation, registerAndFound } from './pilot.js';

// Matches CHUNK_SIZE in src/features/map/world/constants.ts.
const CHUNK_SIZE = 1_000;
// Close and nearly empty, so the first Mole delivery lands within about a minute.
const ASTEROID_OFFSET = 50;
const ASTEROID_CARBON = 10;

// Runs on the dev stack in real time, or on `npm run time-lapse` with E2E_BASE_URL and
// E2E_DATABASE_URL pointing at it.
test('a new pilot completes and claims the first two beginner missions', async ({ page }) => {
  test.setTimeout(240_000);
  const sql = devDb();
  try {
    const pilot = await registerAndFound(page);
    const [station] = await sql<{ id: string; sectorId: string; x: number; y: number }[]>`
      select s.id, s.sector_id as "sectorId", s.x, s.y
      from stations s join users u on u.id = s.user_id
      where u.username = ${pilot}`;
    if (!station) throw new Error('The new pilot has no station');
    const x = station.x + ASTEROID_OFFSET;
    const y = station.y;
    const [asteroid] = await sql<{ id: string }[]>`
      insert into asteroids (x, y, chunk_x, chunk_y, size, sector_id)
      values (${x}, ${y}, ${Math.floor(x / CHUNK_SIZE)}, ${Math.floor(y / CHUNK_SIZE)},
              'small', ${station.sectorId})
      returning id`;
    if (!asteroid) throw new Error('Asteroid was not created');
    await sql`
      insert into asteroid_veins (asteroid_id, vein_type, resource_key, remaining_amount, initial_amount)
      values (${asteroid.id}, 'primary', 'carbon', ${ASTEROID_CARBON}, ${ASTEROID_CARBON})`;

    await page.reload();
    const card = page.getByRole('region', { name: 'Beginner mission' });
    const claim = card.getByRole('button', { name: 'Claim reward' });
    await expect(card).toContainText('Assign a Mole to an asteroid');
    await expect(claim).toBeDisabled();

    // The map centres on the station, so the asteroid sits right of the canvas centre.
    const canvas = page.locator('canvas');
    const click = await besideStation(canvas, ASTEROID_OFFSET);
    const panel = page.getByRole('complementary', { name: 'Asteroid details' });
    await expect(async () => {
      await page.mouse.click(click.x, click.y);
      await expect(panel).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
    await panel.getByRole('button', { name: 'Assign miners' }).click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Assign 1 miner' }).click();
    await expect(form).toBeHidden();

    // Assigning is enough for mission 1; the card notices without a reload.
    await claim.click();
    await expect(card).toContainText('Receive your first delivery');

    // Mission 2 completes on its own once the Mole is home with cargo.
    await expect(claim).toBeEnabled({ timeout: 180_000 });
    // The Mole also emptied the asteroid: that unlocks an achievement, whose celebration covers all.
    const celebration = page.getByRole('dialog', { name: 'Achievement unlocked' });
    await celebration.getByRole('button', { name: 'Continue' }).click();
    await expect(celebration).toBeHidden();
    await claim.click();
    await expect(card).toContainText('Upgrade the Warehouse to level 2');
    const claims = await sql`
      select o.mission_key from user_onboarding o join users u on u.id = o.user_id
      where u.username = ${pilot}`;
    expect(claims.map((row) => row['mission_key']).sort()).toEqual([
      'assign_miner',
      'first_delivery',
    ]);
  } finally {
    await sql.end();
  }
});
