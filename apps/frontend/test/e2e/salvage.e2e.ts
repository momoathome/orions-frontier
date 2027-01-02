import { expect, test } from '@playwright/test';
import { devDb } from './db.js';
import { besideStation, registerAndFound } from './pilot.js';

// Matches CHUNK_SIZE in src/features/map/world/constants.ts.
const CHUNK_SIZE = 1_000;
// Close to the station and small, so one Collector round trip takes about a minute.
const DEBRIS_OFFSET = 50;
const DEBRIS_TITANIUM = 10;

// Battle debris and a freighter wreck go through the same salvage path; the panel names each.
const TARGETS = [
  { kind: 'debris', label: 'Debris' },
  { kind: 'freighter', label: 'wreck' },
] as const;

for (const target of TARGETS) {
  test(`a pilot sends a Collector to ${target.kind} and the cargo reaches the station`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const sql = devDb();
    try {
      const pilot = await registerAndFound(page);
      const [station] = await sql<{ id: string; sectorId: string; x: number; y: number }[]>`
      select s.id, s.sector_id as "sectorId", s.x, s.y
      from stations s join users u on u.id = s.user_id
      where u.username = ${pilot}`;
      if (!station) throw new Error('The new pilot has no station');

      // Debris without a battle: a debris asteroid in scanner range and one idle Collector.
      const x = station.x + DEBRIS_OFFSET;
      const y = station.y;
      const [debris] = await sql<{ id: string }[]>`
      insert into asteroids (x, y, chunk_x, chunk_y, size, kind, sector_id)
      values (${x}, ${y}, ${Math.floor(x / CHUNK_SIZE)}, ${Math.floor(y / CHUNK_SIZE)},
              'small', ${target.kind}, ${station.sectorId})
      returning id`;
      if (!debris) throw new Error('Debris was not created');
      await sql`
      insert into asteroid_veins (asteroid_id, vein_type, resource_key, remaining_amount, initial_amount)
      values (${debris.id}, 'primary', 'titanium', ${DEBRIS_TITANIUM}, ${DEBRIS_TITANIUM})`;
      await sql`
      insert into station_spacecrafts (station_id, spacecraft_key, amount)
      values (${station.id}, 'collector', 1)
      on conflict (station_id, spacecraft_key)
      do update set amount = station_spacecrafts.amount + 1`;
      const titaniumBefore = await titanium(station.id);

      // The map centres on the station, so the debris sits right of the canvas centre.
      await page.reload();
      const canvas = page.locator('canvas');
      await expect(canvas).toBeVisible({ timeout: 15_000 });
      const idle = page
        .getByRole('region', { name: 'Your stations' })
        .getByRole('button', { name: '1 salvager idle' });
      await expect(idle).toBeVisible({ timeout: 15_000 });
      const click = await besideStation(canvas, DEBRIS_OFFSET);
      // Chunks stream in after the first frame; retry the click until the panel opens.
      const panel = page.getByRole('complementary', { name: 'Asteroid details' });
      await expect(async () => {
        await page.mouse.click(click.x, click.y);
        await expect(panel).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 20_000 });
      await expect(panel).toContainText(target.label);

      await panel.getByRole('button', { name: 'Assign salvagers' }).click();
      const form = page.getByRole('dialog');
      await expect(form.getByRole('spinbutton', { name: 'Collector to assign' })).toHaveValue('1');
      await form.getByRole('button', { name: 'Assign 1 salvager' }).click();
      await expect(form).toBeHidden();
      await expect(panel).toContainText('Assigned salvagers (1)');

      await expect(idle).toBeHidden();

      // Out, load, home: the cargo lands and the mined-out debris is gone.
      await expect
        .poll(async () => (await titanium(station.id)) - titaniumBefore, { timeout: 180_000 })
        .toBeGreaterThanOrEqual(DEBRIS_TITANIUM);
      await expect
        .poll(async () => (await sql`select 1 from asteroids where id = ${debris.id}`).length, {
          timeout: 30_000,
        })
        .toBe(0);
    } finally {
      await sql.end();
    }

    async function titanium(stationId: string): Promise<number> {
      const [row] = await sql<{ amount: string }[]>`
      select amount from station_resources
      where station_id = ${stationId} and resource_key = 'titanium'`;
      return Number(row?.amount ?? 0);
    }
  });
}
