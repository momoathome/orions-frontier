import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Coordinate } from '../../src/lib/travel.js';
import { debrisPosition } from '../../src/services/combat/debris.js';

const station = { x: 1_000, y: -500 };
const distance = (a: Coordinate, b: Coordinate) => Math.hypot(a.x - b.x, a.y - b.y);

test('debris keeps clear of the station, of asteroids and of older debris', () => {
  const taken = [{ x: station.x + 260, y: station.y + 150 }];
  for (let fight = 0; fight < 10; fight += 1) {
    const spot = debrisPosition(station, taken);
    assert.ok(distance(spot, station) > 299);
    for (const other of taken) assert.ok(distance(spot, other) >= 200);
    taken.push(spot);
  }
});

test('with every spot taken, debris still lands off the station', () => {
  const taken: Coordinate[] = [];
  for (let fight = 0; fight < 60; fight += 1) taken.push(debrisPosition(station, taken));
  assert.ok(taken.every((spot) => distance(spot, station) > 299));
  assert.equal(new Set(taken.slice(0, 36).map(({ x, y }) => `${x}:${y}`)).size, 36);
});
