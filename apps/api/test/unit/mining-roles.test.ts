import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMineAsteroid, spacecrafts } from '@orions-frontier/game-config';

test('miners work asteroids only, salvagers work debris only', () => {
  assert.equal(canMineAsteroid('mole', 'small', 'asteroid'), true);
  assert.equal(canMineAsteroid('mole', 'small', 'debris'), false);
  assert.equal(canMineAsteroid('collector', 'small', 'debris'), true);
  assert.equal(canMineAsteroid('reclaimer', 'massive', 'debris'), true);
  assert.equal(canMineAsteroid('collector', 'small', 'asteroid'), false);
  assert.equal(canMineAsteroid('merlin', 'small', 'asteroid'), false);
});

test('massive asteroids still need the Titan', () => {
  assert.equal(canMineAsteroid('mole', 'massive', 'asteroid'), false);
  assert.equal(canMineAsteroid('titan', 'massive', 'asteroid'), true);
});

test('every salvager mines slower than the miner of its tier: wrecks are rich enough', () => {
  const rate = (key: string) =>
    spacecrafts.find((spacecraft) => spacecraft.key === key)!.miningRate;
  for (const [salvager, miner] of [
    ['collector', 'mole'],
    ['reclaimer', 'titan'],
  ] as const) {
    assert.ok(
      rate(salvager) < rate(miner),
      `${salvager} ${rate(salvager)} vs ${miner} ${rate(miner)}`
    );
  }
});
