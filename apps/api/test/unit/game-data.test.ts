import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { calculateBuildingUpgradeCost, integrityWaveDamage } from '@orions-frontier/game-config';
import {
  buildingKeys,
  defenseUpgradeKeys,
  researchKeys,
  type GameData,
} from '@orions-frontier/shared';
import { buildApp } from '../../src/app.js';

process.env['CORS_ORIGIN'] = 'https://game.test';
const app = await buildApp({
  jwtSecret: 'game-data-test-secret',
  logger: false,
  realtime: false,
  strictResponses: true,
});
after(() => app.close());

const get = (url: string) =>
  app.inject({ url, headers: { origin: 'https://wiki.test' }, remoteAddress: '10.9.0.1' });

test('anyone can load the complete game data, also from another domain', async () => {
  const response = await get('/api/game-data');
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['access-control-allow-origin'], '*');
  assert.equal(response.headers['cache-control'], 'public, max-age=3600');

  const data = response.json<GameData>();
  const keys = (list: { key: string }[]) => list.map(({ key }) => key).sort();
  assert.deepEqual(keys(data.buildings), [...buildingKeys].sort());
  assert.deepEqual(keys(data.defenses), [...defenseUpgradeKeys].sort());
  assert.deepEqual(keys(data.research), [...researchKeys].sort());
  for (const { key, maxLevel, levels } of [...data.buildings, ...data.defenses, ...data.research]) {
    assert.equal(levels.length, maxLevel, key);
  }
  const core = data.buildings.find(({ key }) => key === 'core');
  assert.ok(core);
  assert.deepEqual(core.levels[0]?.costs, []);
  assert.deepEqual(core.levels[2]?.costs, calculateBuildingUpgradeCost('core', 3));

  // The formula as described: research multiplies after the limit.
  const f = data.formulas.integrity;
  const levels = Object.fromEntries(buildingKeys.map((key) => [key, 8]));
  const hull = buildingKeys.length * Math.round(f.toughnessBase * f.toughnessGrowth ** 7);
  const brace = Math.min(f.braceMax, Math.max(f.braceMin, f.braceBase - 8));
  for (const bombers of [1, 3, 20]) {
    const base = Math.min(brace, ((bombers * f.bomberDamage) / hull) * 100);
    const full = Math.round(base * 1.5);
    assert.equal(integrityWaveDamage(bombers, levels, 1.5), full);
    assert.equal(
      integrityWaveDamage(bombers, levels, 1.5, false),
      Math.round(full * f.sideHitShare)
    );
  }
});

test('every other route stays closed to other domains', async () => {
  for (const url of ['/api/health', '/api/stations']) {
    assert.equal((await get(url)).headers['access-control-allow-origin'], 'https://game.test', url);
  }
});
