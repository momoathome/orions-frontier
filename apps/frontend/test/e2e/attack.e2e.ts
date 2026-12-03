import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { devDb } from './db.js';
import { registerAndFound } from './pilot.js';

// Matches ZOOM_INITIAL and CHUNK_SIZE in src/features/map/world/constants.ts.
const ZOOM_INITIAL = 0.5;
const CHUNK_SIZE = 1_000;
// Inside the asteroid-free ring around the new station.
const TARGET_OFFSET = 150;

test('a pilot opens the attack modal from a foreign station and launches', async ({ page }) => {
  const sql = devDb();
  try {
    const pilot = await registerAndFound(page);
    const [station] = await sql<{ id: string; sectorId: string; x: number; y: number }[]>`
      select s.id, s.sector_id as "sectorId", s.x, s.y
      from stations s join users u on u.id = s.user_id
      where u.username = ${pilot}`;
    if (!station) throw new Error('The new pilot has no station');

    // A player past the newcomer protection, next to the pilot, and one Merlin to send.
    const ownerId = randomUUID();
    const owner = `${pilot}-foe`;
    const x = station.x + TARGET_OFFSET;
    await sql`
      insert into users (id, username, email, password_hash, created_at)
      values (${ownerId}, ${owner}, ${`${owner}@example.test`}, 'none', now() - interval '3 days')`;
    const [target] = await sql<{ id: string }[]>`
      insert into stations (user_id, name, sector_id, x, y, chunk_x, chunk_y)
      values (${ownerId}, ${`${owner} Station`}, ${station.sectorId}, ${x}, ${station.y},
              ${Math.floor(x / CHUNK_SIZE)}, ${Math.floor(station.y / CHUNK_SIZE)})
      returning id`;
    if (!target) throw new Error('The target was not created');
    await sql`
      insert into station_spacecrafts (station_id, spacecraft_key, amount)
      values (${station.id}, 'merlin', 1)`;

    await page.reload();
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    const box = await canvas.boundingBox();
    if (!box) throw new Error('The map canvas has no size');
    const click = {
      x: box.x + box.width / 2 + TARGET_OFFSET * ZOOM_INITIAL,
      y: box.y + box.height / 2,
    };
    // Chunks stream in after the first frame; retry the click until the panel opens.
    const panel = page.getByRole('complementary', { name: 'Target station' });
    await expect(async () => {
      await page.mouse.click(click.x, click.y);
      await expect(panel).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
    await expect(panel).toContainText(owner);
    await expect(panel.getByRole('spinbutton')).toHaveCount(0);

    await panel.getByRole('button', { name: 'Attack' }).click();
    const modal = page.getByRole('dialog');
    const amount = modal.getByRole('spinbutton', { name: 'Merlin to send' });
    await modal.getByRole('button', { name: 'More Merlin' }).click();
    await expect(amount).toHaveValue('1');
    await modal.getByRole('button', { name: 'Fewer Merlin' }).click();
    await expect(amount).toHaveValue('0');
    await modal.getByRole('button', { name: 'Max Merlin' }).click();
    await expect(amount).toHaveValue('1');
    // One Merlin without research: the fleet total equals the ship's own values. Defense does not
    // count in an attack.
    const total = modal.locator('section').filter({ hasText: 'Fleet total' }).last();
    await expect(total).toContainText(/Attack\s*15\s*Speed\s*120\s*Cargo\s*50/);
    const arrival = modal.locator('dl > div').filter({ hasText: 'Arrival' });
    await expect(arrival).toContainText(/\d{2}:\d{2}/);
    // Without Warp Drive there is no warp choice.
    await expect(modal.getByRole('checkbox')).toHaveCount(0);
    await modal.getByRole('button', { name: 'Attack with 1 ship' }).click();
    await expect(modal).toBeHidden();
    await expect(panel).toContainText('Attack launched.');

    const missions = await sql`
      select 1 from combat_missions where defender_station_id = ${target.id}`;
    expect(missions).toHaveLength(1);
  } finally {
    await sql.end();
  }
});
