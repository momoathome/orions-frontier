import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq, getTableColumns, lt } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { pageVisits } from '../../src/lib/db/schema/page-visits.js';
import { utcDay } from '../../src/lib/utc-day.js';
import { countVisit } from '../../src/services/admin/index.js';
import { loadVisitors } from '../../src/services/admin/visits.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { buildTestApp } from '../helpers/test-app.js';

const BROWSER =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const app = await buildTestApp();
const userIds: string[] = [];

before(async () => {
  await runMigrations();
  await initDb();
  await getDb().delete(pageVisits);
});
after(async () => {
  await getDb().delete(pageVisits);
  await deleteTestData({ userIds });
  await app.close();
  await closeDb();
});

const visit = async (
  payload: object,
  remoteAddress: string,
  userAgent: string | undefined = BROWSER
) =>
  (
    await app.inject({
      method: 'POST',
      url: '/api/visits',
      payload,
      remoteAddress,
      headers: { 'user-agent': userAgent },
    })
  ).statusCode;
const rows = () => getDb().select().from(pageVisits);

test('every visit of a browser counts, also in parallel, and crawlers do not', async () => {
  const home = { page: 'home', lang: 'en' };
  const answers = await Promise.all(Array.from({ length: 20 }, () => visit(home, '10.9.0.1')));
  assert.deepEqual(new Set(answers), new Set([204]));
  assert.equal(await visit(home, '10.9.0.1'), 429, 'the 21st of the hour');

  for (const wrong of [{ page: 'map', lang: 'en' }, { page: 'home', lang: 'fr' }, {}]) {
    assert.equal(await visit(wrong, '10.9.0.2'), 400);
  }
  for (let n = 0; n < 25; n += 1) {
    assert.equal(await visit(home, '10.9.0.3', 'Mozilla/5.0 (compatible; Googlebot/2.1)'), 204);
  }
  assert.equal(await visit(home, '10.9.0.3', ''), 204);
  assert.equal(await visit(home, '10.9.0.3'), 204, 'what is not counted uses up nothing');
  assert.equal(
    await visit({ ...home, padding: 'x'.repeat(2_000) }, '10.9.0.4'),
    413,
    'small bodies only'
  );

  assert.deepEqual(await rows(), [{ day: utcDay(new Date()), ...home, visits: 21 }]);
  assert.deepEqual(Object.keys(getTableColumns(pageVisits)), ['day', 'page', 'lang', 'visits']);
});

test('the overview sums full days after the first counted one', async () => {
  const at = (day: number) => new Date(`1998-03-${String(day).padStart(2, '0')}T12:00:00Z`);
  const today = '1998-03-10';
  await getDb().delete(pageVisits);
  assert.deepEqual(await loadVisitors(getDb(), 7, today), {
    firstCountedDay: null,
    counted: null,
  });

  await countVisit({ page: 'home', lang: 'en' }, at(9));
  assert.deepEqual(await loadVisitors(getDb(), 7, today), {
    firstCountedDay: '1998-03-09',
    counted: null,
  });

  await countVisit({ page: 'home', lang: 'en' }, at(6));
  for (const [page, lang, times] of [
    ['guide', 'de', 3],
    ['home', 'en', 1],
  ] as const) {
    for (let n = 0; n < times; n += 1) await countVisit({ page, lang }, at(8));
  }
  await countVisit({ page: 'home', lang: 'en' }, at(10));
  for (const day of [6, 8, 10]) {
    userIds.push((await createTestUser({ createdAt: at(day) })).id);
  }
  assert.deepEqual(await loadVisitors(getDb(), 7, today), {
    firstCountedDay: '1998-03-06',
    counted: {
      from: '1998-03-07',
      to: '1998-03-09',
      visits: 5,
      signups: 1,
      pages: [
        { page: 'guide', lang: 'de', visits: 3 },
        { page: 'home', lang: 'en', visits: 2 },
      ],
    },
  });
  const later = await loadVisitors(getDb(), 7, '1998-03-15');
  assert.equal(later.counted?.from, '1998-03-09', 'the period cuts off the older days');
  await getDb().delete(pageVisits).where(lt(pageVisits.day, '2000-01-01'));
  assert.equal(
    (await getDb().select().from(pageVisits).where(eq(pageVisits.day, today))).length,
    0
  );
});
