import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { devDb } from './db.js';
import { besideStation, registerAndFound } from './pilot.js';

// Matches CHUNK_SIZE in src/features/map/world/constants.ts.
const CHUNK_SIZE = 1_000;
// Inside the asteroid-free ring around the new station.
const TARGET_OFFSET = 150;

test('a pilot opens the attack modal from a foreign station and launches', async ({ page }) => {
  test.setTimeout(60_000);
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
    // Bombers took most of its levels, so the Core is no longer protected.
    await sql`
      insert into station_buildings (station_id, building_key, level, peak_level)
      values (${target.id}, 'core', 2, 2), (${target.id}, 'dock', 1, 9)`;
    await sql`
      insert into station_spacecrafts (station_id, spacecraft_key, amount)
      values (${station.id}, 'merlin', 1), (${station.id}, 'hammer', 1)`;

    await page.reload();
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    const click = await besideStation(canvas, TARGET_OFFSET);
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
    const total = modal.getByRole('group', { name: 'Fleet total' });
    await expect(total).toContainText(/Attack\s*15\s*Speed\s*120\s*Cargo\s*100/);
    const arrival = modal.locator('dl > div').filter({ hasText: 'Arrival' });
    await expect(arrival).toContainText(/\d{2}:\d{2}/);
    // Without Warp Drive there is no warp choice.
    await expect(modal.getByRole('checkbox')).toHaveCount(0);
    // Only a fleet with a bomber has a target to choose.
    const bombTarget = modal.getByRole('combobox', { name: 'Bomber target' });
    await expect(bombTarget).toHaveCount(0);
    await modal.getByRole('button', { name: 'Max Hammer' }).click();
    await expect(bombTarget).toHaveValue('station_defense');
    await bombTarget.selectOption({ label: 'Core' });
    await expect(modal).toContainText('Core unprotected');
    await expect(modal).toContainText(/Destroys the station\s*(No|Possible|Yes)/);
    await bombTarget.selectOption({ label: 'Hangar' });
    await expect(modal).not.toContainText('Core unprotected');
    // However the bomber leaves, no request names a target; the choice returns with the bomber.
    const hammer = modal.getByRole('spinbutton', { name: 'Hammer to send' });
    for (const removeBomber of [
      () => hammer.fill(''),
      async () => {
        await modal.getByRole('button', { name: 'Clear' }).click();
        await modal.getByRole('button', { name: 'Max Merlin' }).click();
      },
    ]) {
      const forecast = page.waitForRequest(
        (request) =>
          request.url().endsWith('/attacks/forecast') && !request.postData()?.includes('hammer')
      );
      await removeBomber();
      await expect(bombTarget).toHaveCount(0);
      expect((await forecast).postDataJSON()).not.toHaveProperty('bombTarget');
      await modal.getByRole('button', { name: 'Max Hammer' }).click();
      await expect(bombTarget).toHaveValue('hangar');
    }
    await expect(modal).toContainText('Levels lost');
    await modal.getByRole('button', { name: 'Attack with 2 ships' }).click();
    await expect(modal).toBeHidden();
    await expect(panel).toContainText('Attack launched.');

    const missions = await sql`
      select bomb_target from combat_missions where defender_station_id = ${target.id}`;
    expect(missions).toEqual([{ bomb_target: 'hangar' }]);
  } finally {
    await sql.end();
  }
});
