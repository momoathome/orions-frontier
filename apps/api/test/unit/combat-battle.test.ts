import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lootFromStock, resolveBattle } from '../../src/services/combat/battle.js';

const noResearch = { attack: 1, shipDefense: 1, stationDefense: 1 };
const fleet = (id: string, spacecraftKey: string, amount: number, lockedAmount = 0) => ({
  id,
  spacecraftKey,
  amount,
  lockedAmount,
});

test('the attacker wins with more power, keeps most ships and wipes out the docked defenders', () => {
  // Defense: 1 Merlin (8) + 4 docked Moles + 1 docked Mole (3 each) + station 2 = 25 against 30.
  const battle = resolveBattle(
    [
      { key: 'fighter', amount: 3, spacecraft: { attack: 10 } },
      { key: 'bomber', amount: 1, spacecraft: { attack: 0 } },
    ],
    [fleet('a-merlin', 'merlin', 1), fleet('m1', 'mole', 4), fleet('m2', 'mole', 3, 2)],
    2,
    noResearch,
    noResearch
  );
  // Share (25/30)^1.5 = 0.76: 3 fighters lose floor(2.28) = 2, the single bomber floor(0.76) = 0.
  assert.deepEqual([...battle.attackerLosses], [['fighter', 2]]);
  assert.deepEqual(
    [...battle.defenderLosses],
    [
      ['a-merlin', 1],
      ['m1', 4],
      ['m2', 1],
    ]
  );
  assert.equal(battle.attackerPower, 30);
  assert.equal(battle.defenderPower, 25);
  assert.equal(battle.winner, 'attacker');
});

test('the winner loses less the clearer its superiority', () => {
  const ships = (amount: number) => [{ key: 'x', amount, spacecraft: { attack: 10 } }];
  // Four times the power: (1/4)^1.5 = 12.5% of 100 ships.
  assert.deepEqual(
    [...resolveBattle(ships(100), [], 250, noResearch, noResearch).attackerLosses],
    [['x', 12]]
  );
  // An undefended station costs nothing.
  assert.equal(resolveBattle(ships(10), [], 0, noResearch, noResearch).attackerLosses.size, 0);
});

test('a defending win destroys the whole wave and costs the defender by the same rule', () => {
  // 10 attack against 8 Moles (24) + station 16 = 40: the defender loses (1/4)^1.5 of 8 = 1 Mole.
  const lost = resolveBattle(
    [{ key: 'x', amount: 1, spacecraft: { attack: 10 } }],
    [fleet('m', 'mole', 8)],
    16,
    noResearch,
    noResearch
  );
  assert.equal(lost.winner, 'defender');
  assert.deepEqual([...lost.attackerLosses], [['x', 1]]);
  assert.deepEqual([...lost.defenderLosses], [['m', 1]]);
  // Equal power: the defender holds, and both sides fall.
  const even = resolveBattle(
    [{ key: 'x', amount: 2, spacecraft: { attack: 12 } }],
    [fleet('m', 'mole', 8)],
    0,
    noResearch,
    noResearch
  );
  assert.equal(even.winner, 'defender');
  assert.deepEqual([...even.attackerLosses], [['x', 2]]);
  assert.deepEqual([...even.defenderLosses], [['m', 8]]);
});

const stock = (amounts: Record<string, number>) =>
  Object.entries(amounts).map(([resourceKey, amount]) => ({ resourceKey, amount }));

test('short cargo is split in proportion to the lootable amounts', () => {
  // Above the protected 100, 30% is lootable: 1,200 Carbon, 200 Kyber, 600 Titanium.
  const resources = stock({ carbon: 4_100, hydrogenium: 100, kyber: 767, titanium: 2_100 });
  assert.deepEqual(lootFromStock(resources, 100, 500), { carbon: 300, kyber: 50, titanium: 150 });
  assert.deepEqual(lootFromStock(resources, 100, 0), {});
});

test('enough cargo takes every lootable amount and nothing more', () => {
  const resources = stock({ carbon: 4_100, kyber: 767, titanium: 2_100 });
  const all = { carbon: 1_200, kyber: 200, titanium: 600 };
  assert.deepEqual(lootFromStock(resources, 100, 2_000), all);
  assert.deepEqual(lootFromStock(resources, 100, 9_000), all);
  assert.deepEqual(lootFromStock(stock({ carbon: 50 }), 100, 500), {});
});

test('rounding leftovers fill the cargo without exceeding a lootable amount', () => {
  // Lootable: 3 Carbon, 1 Kyber, 3 Titanium.
  const lootable: Record<string, number> = { carbon: 3, kyber: 1, titanium: 3 };
  const resources = stock({ carbon: 10, kyber: 4, titanium: 10 });
  for (let cargo = 1; cargo <= 8; cargo += 1) {
    const loot = lootFromStock(resources, 0, cargo);
    const total = Object.values(loot).reduce((sum, amount) => sum + amount, 0);
    assert.equal(total, Math.min(cargo, 7), `cargo ${cargo}`);
    for (const [key, amount] of Object.entries(loot)) {
      assert.ok(amount <= (lootable[key] ?? 0), `cargo ${cargo}: ${key}`);
    }
  }
});
