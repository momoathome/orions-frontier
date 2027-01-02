import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import type { CombatReport, LogbookEntry } from '@orions-frontier/shared';
import { devDb } from './db.js';
import { besideStation, registerAndFound } from './pilot.js';

// Matches CHUNK_SIZE in src/features/map/world/constants.ts.
const CHUNK_SIZE = 1_000;
const TARGET_OFFSET = 150;
const ASTEROID_OFFSET = -150;
const FIGHTERS = 'merlin comet javelin sentinel ares hammer nova horus reaper'.split(' ');
const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1366, height: 650 },
  { width: 1024, height: 768, touch: true },
  { width: 768, height: 1024, touch: true },
];
const LONG_NAME = 'Commander of the Outermost Rim';

/** What a player would notice in the topmost window: cut content, or a main button out of sight. */
function faults(page: Page) {
  return page.evaluate(() => {
    const open = [...document.querySelectorAll('dialog:modal .ui-modal-window')].at(-1);
    if (!open) return ['no window is open'];
    const found: string[] = [];
    const frame = open.getBoundingClientRect();
    if (frame.left < 0 || frame.right > innerWidth || frame.top < 0 || frame.bottom > innerHeight) {
      found.push('window is larger than the screen');
    }
    for (const element of open.querySelectorAll<HTMLElement>('*')) {
      const style = getComputedStyle(element);
      if (style.display === 'inline' || element.clientWidth <= 1) continue;
      // The research tree is panned by hand; an ellipsis shortens a name on purpose.
      if (element.closest('svg, .touch-none') || style.textOverflow === 'ellipsis') continue;
      if (element.scrollWidth > element.clientWidth + 1) {
        found.push(`${element.tagName}.${element.className} is too wide`);
      }
    }
    for (const button of open.querySelectorAll('footer .ui-btn-primary, footer .ui-btn-attack')) {
      const box = button.getBoundingClientRect();
      if (box.bottom > innerHeight || box.right > innerWidth) found.push('main button is hidden');
    }
    if (matchMedia('(pointer: coarse)').matches) {
      for (const control of open.querySelectorAll<HTMLElement>('button, select, textarea, label')) {
        const { width, height } = control.getBoundingClientRect();
        // The tree is zoomed with two fingers; a label that only names a field is no target.
        if (height === 0 || control.closest('.touch-none')) continue;
        if (control.tagName === 'LABEL' && !control.querySelector('[type=checkbox]')) continue;
        if (width < 39.5 || height < 39.5) {
          found.push(
            `${control.tagName} "${control.ariaLabel ?? control.textContent.trim()}" is only ${Math.round(width)} × ${Math.round(height)}`
          );
        }
      }
    }
    return [...new Set(found)];
  });
}

/** Checks the open window at every size and keeps a picture of each for the eye, then closes it. */
async function checkWindow(page: Page, name: string) {
  const device = await page.context().newCDPSession(page);
  for (const { touch = false, ...size } of SIZES) {
    await page.setViewportSize(size);
    // A tablet, not a small desktop window: the main pointer is a finger.
    await device.send('Emulation.setDeviceMetricsOverride', {
      ...size,
      deviceScaleFactor: 1,
      mobile: touch,
    });
    await device.send('Emulation.setTouchEmulationEnabled', { enabled: touch });
    await page.waitForTimeout(250);
    await page.screenshot({ path: test.info().outputPath(`${name}-${size.width}.png`) });
    expect.soft(await faults(page), `${name} at ${size.width} × ${size.height}`).toEqual([]);
  }
  await device.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await device.send('Emulation.clearDeviceMetricsOverride');
  await device.detach();
  await page.setViewportSize({ width: 1440, height: 900 });
  const windows = page.locator('dialog:modal');
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(windows).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
}

test('every main window fits on desktops, laptops and tablets', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const sql = devDb();
  try {
    const pilot = await registerAndFound(page);
    const [station] = await sql<
      { id: string; userId: string; sectorId: string; x: number; y: number }[]
    >`
      select s.id, s.user_id as "userId", s.sector_id as "sectorId", s.x, s.y
      from stations s join users u on u.id = s.user_id
      where u.username = ${pilot}`;
    if (!station) throw new Error('The new pilot has no station');
    const chunk = (value: number) => Math.floor(value / CHUNK_SIZE);

    // Full lists: every fighter, two miners, both freighters, warp, a colony, a foe, an asteroid.
    for (const key of [...FIGHTERS, 'mole', 'titan', 'courier', 'hauler']) {
      await sql`
        insert into station_spacecrafts (station_id, spacecraft_key, amount)
        values (${station.id}, ${key}, 1200)
        on conflict (station_id, spacecraft_key) do update set amount = 1200`;
    }
    for (const key of ['warp_drive', 'colony_logistics', 'long_range_survey']) {
      await sql`
        insert into user_research (user_id, technology_key, level)
        values (${station.userId}, ${key}, 1)`;
    }
    const foeId = randomUUID();
    await sql`
      insert into users (id, username, email, password_hash, created_at)
      values (${foeId}, ${`${pilot}-foe`}, ${`${pilot}-foe@example.test`}, 'none',
              now() - interval '3 days')`;
    const addStation = (userId: string, name: string, x: number, y: number) => sql`
      insert into stations (user_id, name, sector_id, x, y, chunk_x, chunk_y)
      values (${userId}, ${name}, ${station.sectorId}, ${x}, ${y}, ${chunk(x)}, ${chunk(y)})`;
    await addStation(foeId, LONG_NAME, station.x + TARGET_OFFSET, station.y);
    await addStation(station.userId, `${LONG_NAME} Colony`, station.x, station.y + 400);
    const rockX = station.x + ASTEROID_OFFSET;
    const [asteroid] = await sql<{ id: string }[]>`
      insert into asteroids (x, y, chunk_x, chunk_y, size, sector_id)
      values (${rockX}, ${station.y}, ${chunk(rockX)}, ${chunk(station.y)}, 'small',
              ${station.sectorId})
      returning id`;
    if (!asteroid) throw new Error('Asteroid was not created');
    await sql`
      insert into asteroid_veins (asteroid_id, vein_type, resource_key, remaining_amount, initial_amount)
      values (${asteroid.id}, 'primary', 'carbon', 90000, 90000)`;

    // The largest battle there is: nine types on each side, every resource looted.
    const fleet = Object.fromEntries(FIGHTERS.map((key, index) => [key, 1200 + index]));
    const losses = Object.fromEntries(FIGHTERS.map((key, index) => [key, index * 150]));
    const power = Object.fromEntries(FIGHTERS.map((key, index) => [key, 18_000 + index * 24_500]));
    const now = new Date().toISOString();
    const party = { allianceTag: 'ORION', stationName: `${LONG_NAME} Station`, x: -12345, y: 6789 };
    const combat = {
      id: randomUUID(),
      attackerStationId: station.id,
      defenderStationId: randomUUID(),
      attackerUserId: station.userId,
      defenderUserId: foeId,
      side: 'attacker',
      attackerFleet: fleet,
      attackerAmount: 10_836,
      attackerShipAttack: power,
      attacker: { ...party, userName: LONG_NAME },
      defender: { ...party, userName: `${LONG_NAME} II` },
      attackerLosses: 5400,
      defenderLosses: 5400,
      attackerShipLosses: losses,
      defenderShipLosses: { ...losses, merlin: 1200 },
      winner: 'attacker',
      loot: { carbon: 12500, titanium: 9800, hydrogenium: 7400, kyber_crystal: 900, astatine: 120 },
      bombersShotDown: 1200,
      targetHit: true,
      integrityDamage: 35,
      defenderIntegrity: 40,
      coreProtected: false,
      stationDestroyed: false,
      bombTarget: 'dock',
      levelsLost: 2,
      buildingDamage: null,
      scouting: { stationDefense: 48_000, dockedShips: fleet, shipDefense: losses },
      status: 'resolved',
      arrivesAt: now,
      createdAt: now,
      resolvedAt: now,
      returnTripId: null,
    } satisfies CombatReport;
    const entry = { stationId: station.id, occurredAt: now, combatId: null };
    const logbook = [
      {
        ...entry,
        id: randomUUID(),
        type: 'combat_resolved',
        summary: 'Attack succeeded (losses: 5400 attacker, 5400 defender).',
        data: null,
        combatId: combat.id,
      },
      ...Array.from({ length: 40 }, () => ({
        ...entry,
        id: randomUUID(),
        type: 'building_completed' as const,
        summary: 'Warehouse upgraded to level 12',
        data: { buildingKey: 'warehouse', newLevel: 12 },
      })),
    ] satisfies LogbookEntry[];
    await page.route(/\/me\/logbook/, (route) => route.fulfill({ json: logbook }));
    await page.route(/\/me\/combats\/[^/]+$/, (route) => route.fulfill({ json: combat }));
    await page.route(/\/me\/away-report$/, (route) =>
      route.fulfill({
        json: {
          since: new Date(Date.now() - 9 * 3_600_000).toISOString(),
          until: now,
          delivered: { carbon: 12500, titanium: 9800, hydrogenium: 7400 },
          looted: combat.loot,
          lost: [{ stationId: station.id, resources: { carbon: 4200 } }],
          entries: logbook,
        },
      })
    );

    await page.reload();
    const modal = page.locator('dialog:modal').last();
    await expect(modal).toContainText('While you were away');
    await checkWindow(page, 'away');

    const bar = (name: RegExp) => page.getByRole('banner').getByRole('button', { name });
    await bar(/^Logbook/).click();
    await expect(modal.getByText('Victory')).toBeVisible();
    await checkWindow(page, 'logbook');
    await bar(/^Logbook/).click();
    await modal.getByRole('button', { name: /Attack succeeded/ }).click();
    await checkWindow(page, 'report');
    for (const name of ['Research', 'Messages', 'Ranking', 'Achievements', 'Feedback']) {
      if (!['Research', 'Messages'].includes(name)) await bar(/^Account/).click();
      await bar(new RegExp(`^${name}`)).click();
      await checkWindow(page, name.toLowerCase());
    }
    await bar(/^Research/).click();
    await modal.getByRole('button', { name: /^Point Defense/ }).click();
    await checkWindow(page, 'research-detail');

    // A long talk with the foe, and enough other commanders to fill the list.
    await sql`
      insert into direct_messages (sender_id, recipient_id, body, created_at)
      select case when n % 3 = 0 then ${station.userId}::uuid else ${foeId}::uuid end,
             case when n % 3 = 0 then ${foeId}::uuid else ${station.userId}::uuid end,
             repeat('Leave my asteroids alone, commander. ', 1 + n % 6),
             now() - n * interval '7 minutes'
      from generate_series(1, 25) n`;
    await page.reload();
    await bar(/^Messages/).click();
    await modal.getByRole('button', { name: new RegExp(`${pilot}-foe`) }).click();
    await expect(modal.getByRole('article').first()).toBeVisible();
    await checkWindow(page, 'conversation');

    for (const area of ['Game', 'Notifications', 'Account']) {
      await bar(/^Account/).click();
      await page.getByRole('button', { name: 'Settings' }).click();
      await modal.getByRole('button', { name: new RegExp(`^${area}`) }).click();
      await checkWindow(page, `settings-${area.toLowerCase()}`);
    }
    await bar(/^Account/).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await modal.getByRole('button', { name: /^Account/ }).click();
    await modal.getByRole('button', { name: 'Change', exact: true }).click();
    await checkWindow(page, 'password');

    await bar(/^Alliance/).click();
    await expect(modal.getByText('Found an alliance')).toBeVisible();
    await checkWindow(page, 'alliance-outside');
    await bar(/^Alliance/).click();
    await modal.getByLabel('Tag, 2 to 5 characters').fill(pilot.slice(-5));
    await modal.getByLabel('Name', { exact: true }).fill(`${pilot} Union`);
    await modal.getByRole('button', { name: 'Found', exact: true }).click();
    await expect(modal.getByRole('heading', { name: 'Members', exact: true })).toBeVisible();
    await checkWindow(page, 'alliance');

    const canvas = page.locator('canvas');
    /** Chunks stream in after the first frame; retry the click until the panel opens. */
    async function openPanel(offset: number, name: string) {
      await page.reload();
      await expect(canvas).toBeVisible({ timeout: 15_000 });
      const click = await besideStation(canvas, offset);
      const panel = page.getByRole('complementary', { name });
      await expect(async () => {
        await page.mouse.click(click.x, click.y);
        await expect(panel).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 20_000 });
      return panel;
    }
    const target = await openPanel(TARGET_OFFSET, 'Target station');
    await target.getByRole('button', { name: 'Attack' }).click();
    await modal.getByRole('button', { name: 'Select all' }).click();
    await expect(modal.getByText('Win chance')).toBeVisible();
    await checkWindow(page, 'attack');

    const rock = await openPanel(ASTEROID_OFFSET, 'Asteroid details');
    await rock.getByRole('button', { name: 'Assign miners' }).click();
    await modal.getByRole('button', { name: 'Select all' }).click();
    await expect(modal.getByText('Round trip')).toBeVisible();
    await checkWindow(page, 'assign');

    await page
      .getByRole('button', { name: `${pilot} Station` })
      .last()
      .click();
    await page.getByRole('button', { name: 'Buildings', exact: true }).click();
    await page.getByRole('button', { name: 'Core levels' }).click();
    await checkWindow(page, 'levels');
    await page.getByRole('button', { name: 'Logistics', exact: true }).click();
    await page.getByRole('button', { name: 'Send cargo' }).click();
    await checkWindow(page, 'cargo');
  } finally {
    await sql.end();
  }
});
