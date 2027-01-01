import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRACTS } from '@orions-frontier/game-config';
import { entriesOf, required } from '@orions-frontier/shared';
import { listCandidates, targetKey } from '../../src/services/contracts/candidates.js';
import { drawOffers, type ContractOffer } from '../../src/services/contracts/offers.js';
import {
  incomeOf,
  isRare,
  roomFor,
  storageOf,
  valueOf,
  type ContractPlayer,
} from '../../src/services/contracts/player.js';
import { mostOf } from '../../src/services/contracts/rewards.js';
import { GENERATED_PLAYERS } from '../../src/tools/contracts/generated.js';
import { CONTRACT_PROFILES } from '../../src/tools/contracts/profiles.js';

const DAYS = 300;
const { EFFORT, REWARD } = CONTRACTS;
const profile = (name: string): ContractPlayer => required(CONTRACT_PROFILES[name], name);

/** Consecutive days, each knowing the offers of the day before. */
function* contractDays(name: string, player: ContractPlayer, days = DAYS) {
  let yesterday = new Set<string>();
  for (let day = 1; day <= days; day += 1) {
    const offers = drawOffers(player, name, `day-${day}`, yesterday);
    yield { day, offers, yesterday };
    yesterday = new Set(offers.map(({ target }) => targetKey(target)));
  }
}

const count = <T>(items: readonly T[], matches: (item: T) => boolean) =>
  items.filter(matches).length;

function assertOffer(player: ContractPlayer, offer: ContractOffer, label: string) {
  const { target, effort, hours, value, reward } = offer;
  assert.ok(effort >= EFFORT.MIN && effort <= EFFORT.MAX, `${label}: effort ${effort}`);
  assert.ok(hours >= CONTRACTS.HOURS / 2, `${label}: ${hours} hours`);
  const due = effort * incomeOf(player) * REWARD.SHARE_OF_EFFORT * REWARD.KIND_FACTOR[target.kind];
  assert.ok(value <= due, `${label}: pays ${value} of ${due}`);
  // Rounding to whole ships and tens may cost a few units; more only if no resource may pay more.
  const atMost = entriesOf(reward.resources).some(
    ([key, amount]) => amount > mostOf(player, key) - 20
  );
  assert.ok(value > due - 70 || atMost, `${label}: pays only ${value} of ${due}`);

  if (target.kind === 'mining') {
    const { resourceKey, amount, share, targetShare } = target;
    const pace = player.minedPerHour[resourceKey] ?? 0;
    assert.ok(amount > pace * hours * 1.4, `${label}: needs a change`);
    assert.ok(share < targetShare && targetShare <= 0.6 + 1e-9, `${label}: share ${targetShare}`);
    assert.ok(amount <= (player.reachableReserves[resourceKey] ?? 0), `${label}: within reach`);
    const room = player.stations.reduce((sum, s) => sum + roomFor(player, s, resourceKey), 0);
    assert.ok(amount <= room, `${label}: fits the free storage`);
    assert.equal(reward.resources[resourceKey], undefined, `${label}: pays in what it asks for`);
  } else if (target.kind === 'shipyard') {
    assert.ok(target.amount <= CONTRACTS.SHIPS_ASKED.MAX, `${label}: ${target.amount} ships`);
  } else if (target.kind === 'building' || target.kind === 'defense') {
    assert.ok(target.upgrades.length > 0, `${label}: asks for an upgrade`);
    for (const { fromLevel } of target.upgrades) {
      assert.ok(target.toLevel > fromLevel, `${label}: asks for a level`);
    }
  } else {
    assert.ok(target.toLevel > target.fromLevel, `${label}: asks for a level`);
  }

  const craft = reward.spacecraft;
  if (craft) {
    assert.notEqual(craft.key, 'settler', label);
    assert.ok(craft.amount >= 1 && craft.amount <= REWARD.MAX_SHIPS, label);
    assert.ok(value - valueOf(reward.resources) <= due * REWARD.MAX_SHIP_SHARE, label);
  }
  for (const [key, amount] of entriesOf(reward.resources)) {
    const least = isRare(key) ? REWARD.MIN_RARE_AMOUNT : 10;
    assert.ok(amount >= least, `${label}: only ${amount} ${key}`);
    assert.ok(amount <= mostOf(player, key), `${label}: ${amount} ${key} are too much of one`);
    const capacity = Math.max(...player.stations.map((s) => storageOf(player, s)));
    assert.ok(amount <= capacity, `${label}: ${amount} ${key} fit no storage`);
  }
  const rare = entriesOf(reward.resources).filter(([key]) => isRare(key));
  assert.ok(
    valueOf(Object.fromEntries(rare)) <= due * REWARD.MAX_RARE_SHARE,
    `${label}: too much Kyber or Astatine`
  );
}

/** Checks every offer; returns the smallest board and whether Kyber was ever paid. */
function assertDays(name: string, player: ContractPlayer, days: number) {
  let least = Infinity;
  let paysKyber = false;
  const possible = listCandidates(player);
  const kindsPossible = new Set(possible.map(({ target }) => target.kind)).size;
  for (const { day, offers } of contractDays(name, player, days)) {
    const label = `${name}, day ${day}`;
    least = Math.min(least, offers.length);
    paysKyber ||= offers.some(({ reward }) => (reward.resources.kyber_crystal ?? 0) > 0);
    for (const offer of offers) {
      assertOffer(player, offer, `${label} ${targetKey(offer.target)}`);
    }
    const keys = new Set(offers.map(({ target }) => targetKey(target)));
    assert.equal(keys.size, offers.length, `${label}: repeats a target`);
    const kinds = offers.map(({ target }) => target.kind);
    for (const kind of kinds) {
      assert.ok(count(kinds, (other) => other === kind) <= CONTRACTS.MAX_PER_KIND, label);
    }
    assert.ok(
      new Set(kinds).size >= Math.min(CONTRACTS.MIN_KINDS, kindsPossible),
      `${label}: ${kinds.join()}`
    );
    const asked = offers.reduce(
      (sum, { target }) => sum + (target.kind === 'mining' ? target.targetShare : 0),
      0
    );
    assert.ok(asked <= CONTRACTS.MINING.MAX_TOTAL_SHARE, `${label}: mining ${asked}`);
    // Three contracts come to at most 16 hours of effort, so they pay at most 8 hours of income.
    const best = offers.map(({ value }) => value).sort((a, b) => b - a);
    const three = best.slice(0, 3).reduce((sum, value) => sum + value, 0);
    assert.ok(three <= incomeOf(player) * 16 * REWARD.SHARE_OF_EFFORT, `${label}: ${three}`);
  }
  return { least, paysKyber };
}

/** Smallest board of the profiles that cannot always get five offers. */
const FEWER_OFFERS = new Map([
  // Without miners nothing is payable; the beginner missions lead out of that.
  ['No miners at all', 0],
  ['New player', 3],
  // Nothing left to upgrade.
  ['Everything at its highest level', 4],
]);

for (const [name, player] of Object.entries(CONTRACT_PROFILES)) {
  test(`contracts fit every day: ${name}`, () => {
    const { least } = assertDays(name, player, DAYS);
    assert.ok(least >= (FEWER_OFFERS.get(name) ?? CONTRACTS.OFFERS_PER_DAY), `${least} offers`);
  });
}

test('contracts fit a hundred generated players of all stages and styles', () => {
  const results = Object.entries(GENERATED_PLAYERS).map(([name, player]) => ({
    name,
    ...assertDays(name, player, 40),
  }));
  assert.equal(results.length, 100);
  for (const { name, least } of results) assert.ok(least >= 2, `${name}: ${least} offers`);
  assert.ok(count(results, ({ least }) => least === CONTRACTS.OFFERS_PER_DAY) >= 80);
  assert.ok(count(results, ({ paysKyber }) => paysKyber) >= 30);
});

test('no upgrade is asked for that the storage can never pay', () => {
  const player = profile('Middle, scanner left behind');
  const home = required(player.stations[0], 'home');
  const asksForHangar = (warehouse: number) =>
    listCandidates({
      ...player,
      minedPerHour: { carbon: 2_000, titanium: 2_000, hydrogenium: 1_000, kyber_crystal: 50 },
      stations: [{ ...home, buildings: { ...home.buildings, warehouse } }],
    }).some(
      ({ target }) =>
        target.kind === 'building' && target.upgrades.some(({ key }) => key === 'hangar')
    );
  // Hangar 9 costs 8,780 Titanium; a warehouse at level 1 holds 5,000.
  assert.ok(asksForHangar(8));
  assert.ok(!asksForHangar(1));
});

test('a day repeats the day before only if nothing else fits', () => {
  for (const { day, offers, yesterday } of contractDays(
    'Large with four stations',
    profile('Large with four stations')
  )) {
    assert.ok(!offers.some(({ target }) => yesterday.has(targetKey(target))), `day ${day}`);
  }
});

test('the same player and day always give the same offers, other days and players do not', () => {
  const player = profile('Two resources at 7,500 per hour');
  const offers = drawOffers(player, 'a', '2026-12-31');
  assert.deepEqual(drawOffers(player, 'a', '2026-12-31'), offers);
  assert.notDeepEqual(drawOffers(player, 'a', '2027-01-01'), offers);
  assert.notDeepEqual(drawOffers(player, 'b', '2026-12-31'), offers);
});

test('a one-sided miner is asked for half their fleet on the other resource', () => {
  const mining = listCandidates(profile('Two resources at 7,500 per hour')).find(
    ({ target }) => target.kind === 'mining' && target.resourceKey === 'carbon'
  );
  assert.ok(mining?.target.kind === 'mining');
  assert.equal(mining.target.amount, 90_000);
  assert.equal(mining.target.atCurrentPace, 60_000);
  assert.equal(mining.effort, 4);
});

test('a building far behind gets several levels, one level too dear is left out', () => {
  const player = profile('Middle, scanner left behind');
  const home = required(player.stations[0], 'home');
  const at2000 = { ...player, minedPerHour: { carbon: 1_000, titanium: 1_000, hydrogenium: 0 } };
  const buildings = listCandidates(at2000).flatMap(({ target }) =>
    target.kind === 'building' ? [target] : []
  );
  assert.deepEqual(
    buildings.find(({ upgrades }) => upgrades[0]?.key === 'scanner'),
    {
      kind: 'building',
      stationId: 'home',
      toLevel: 6,
      upgrades: [{ key: 'scanner', fromLevel: 1 }],
    }
  );
  // Core 9 alone costs more than 17 hours of this income.
  assert.equal(home.buildings.core, 8);
  assert.ok(!buildings.some(({ upgrades }) => upgrades.some(({ key }) => key === 'core')));
});

test('defenses too cheap on their own are asked for together, up to one common level', () => {
  const player = profile('Middle, defenses left behind');
  const defensesAt = (perHour: number) =>
    listCandidates({ ...player, minedPerHour: { carbon: perHour, titanium: perHour } }).flatMap(
      ({ target, effort }) => (target.kind === 'defense' ? [{ ...target, effort }] : [])
    );
  // At 15,000 per hour no single defense takes an hour.
  const [together, ...others] = defensesAt(7_500);
  assert.ok(together);
  assert.equal(others.length, 0);
  assert.ok(together.upgrades.length > 1);
  assert.ok(together.effort >= EFFORT.MIN);
  // At 2,000 they are worth a contract each.
  assert.ok(defensesAt(1_000).every(({ upgrades }) => upgrades.length === 1));
});

test('small upgrades only rise further above the middle building if together they are too little', () => {
  const player = profile('Second day, strong miners and no warships');
  const home = required(player.stations[0], 'home');
  const levels = { core: 7, shipyard: 7, warehouse: 7, scanner: 7, hangar: 7, laboratory: 7 };
  const highestAt = (perHour: number) =>
    Math.max(
      ...listCandidates({
        ...player,
        stations: [{ ...home, buildings: levels }],
        minedPerHour: { carbon: perHour / 3, titanium: perHour / 3, hydrogenium: perHour / 3 },
      }).flatMap(({ target }) => (target.kind === 'building' ? [target.toLevel] : []))
    );
  // All six together are worth a contract at level 8.
  assert.equal(highestAt(20_000), 8);
  // Only the two cheapest are too small on their own, and need level 9 for an hour.
  assert.equal(highestAt(10_000), 9);
});

test('cheap ships are asked for in larger numbers, but never more than the limit', () => {
  const player = profile('Middle, defenses left behind');
  const home = required(player.stations[0], 'home');
  const comets = (perHour: number) =>
    listCandidates({
      ...player,
      stations: [{ ...home, freeCrew: 1_000 }],
      minedPerHour: { carbon: perHour / 2, titanium: perHour / 2 },
    }).flatMap(({ target }) =>
      target.kind === 'shipyard' && target.spacecraftKey === 'comet' ? [target.amount] : []
    );
  // One Comet costs 260.
  assert.deepEqual(comets(2_000), [16]);
  assert.deepEqual(comets(10_000), [39]);
  assert.deepEqual(comets(30_000), []);
});

test('a target beyond the storage gets half the amount and time', () => {
  const carbon = listCandidates(profile('New player')).find(
    ({ target }) => target.kind === 'mining' && target.resourceKey === 'carbon'
  );
  assert.equal(carbon?.hours, CONTRACTS.HOURS / 2);
});
