import assert from 'node:assert/strict';
import test from 'node:test';
import { dronePrice, dronePriceBaseAfterLaunch, VOYAGER_DRONE } from '@orions-frontier/game-config';

const HOUR = 3_600_000;
const at = (hours: number) => new Date(Date.UTC(2027, 0, 1) + hours * HOUR);

test('each launch doubles the drone price, and the sixth in a row costs Kyber Crystal', () => {
  let baseAt: Date | null = null;
  const prices = Array.from({ length: 7 }, () => {
    const { costs } = dronePrice(baseAt, at(0));
    baseAt = dronePriceBaseAfterLaunch(baseAt, at(0));
    return [costs.hydrogenium, costs.carbon, costs.kyber_crystal];
  });
  assert.deepEqual(prices, [
    [800, 300, undefined],
    [1_600, 600, undefined],
    [3_200, 1_200, undefined],
    [6_400, 2_400, undefined],
    [12_800, 4_800, undefined],
    [25_600, 9_600, 1_000],
    [51_200, 19_200, 2_000],
  ]);
});

test('the price halves every 48 hours from the first launch, whatever follows', () => {
  const first = dronePriceBaseAfterLaunch(null, at(0));
  const second = dronePriceBaseAfterLaunch(first, at(40));
  assert.equal(dronePrice(second, at(40)).factor, 4);
  assert.deepEqual(dronePrice(second, at(40)).halvesAt, at(48));
  assert.equal(dronePrice(second, at(48)).factor, 2);
  assert.deepEqual(dronePrice(second, at(96)), {
    costs: VOYAGER_DRONE.costs,
    step: 0,
    factor: 1,
    halvesAt: null,
  });
  // A launch long after the price has settled starts over.
  assert.deepEqual(dronePriceBaseAfterLaunch(second, at(200)), at(248));
});
