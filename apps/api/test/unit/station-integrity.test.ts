import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  coarseIntegrity,
  colonyCargoProblem,
  currentIntegrity,
  defaultColonyCargo,
  MIN_COLONY_CARGO,
} from '@orions-frontier/game-config';

test('integrity regenerates one point per full hour up to 100', () => {
  const updatedAt = new Date('2030-01-01T00:00:00Z');
  const at = (hours: number) => new Date(updatedAt.getTime() + hours * 3_600_000);
  assert.equal(currentIntegrity(40, updatedAt, at(2.9)), 42);
  assert.equal(currentIntegrity(95, updatedAt, at(24)), 100);
  assert.equal(currentIntegrity(40, updatedAt, at(-1)), 40);
  // Structural Reinforcement raises the cap to 125.
  assert.equal(currentIntegrity(95, updatedAt, at(24), 125), 119);
  assert.equal(currentIntegrity(95, updatedAt, at(48), 125), 125);
});

test('outsiders see integrity in four coarse tiers', () => {
  assert.deepEqual([0, 1, 25, 26, 51, 76, 100].map(coarseIntegrity), [0, 25, 25, 50, 75, 100, 100]);
});

test('colony cargo needs the starting resources, fits the settler and the stock', () => {
  assert.equal(colonyCargoProblem(defaultColonyCargo()), null);
  assert.match(colonyCargoProblem({ ...MIN_COLONY_CARGO, carbon: 1 }) ?? '', /at least/);
  assert.match(colonyCargoProblem({ ...MIN_COLONY_CARGO, kyber_crystal: 5_000 }) ?? '', /at most/);
  assert.match(colonyCargoProblem({ ...MIN_COLONY_CARGO, carbon: 2.5 }) ?? '', /./);
  assert.equal(
    colonyCargoProblem(MIN_COLONY_CARGO, { ...MIN_COLONY_CARGO, carbon: 249 }),
    'Insufficient carbon'
  );
});
