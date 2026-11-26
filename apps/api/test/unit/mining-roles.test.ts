import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMineAsteroid } from '@orions-frontier/game-config';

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
