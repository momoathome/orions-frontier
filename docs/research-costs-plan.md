# Research costs: implementation plan

Status: decided on 2026-12-01, implemented in `packages/game-config/src/research.ts`. The dev DB was set up anew, so there is no data migration for existing game
states.

## Cost formula

**Price of a level = base price of the tier × weight × level factor.** The sum is distributed by the resource profile of the column. Rare resources come on top.

**Base price at level 1:** as many hours of income as a reference player has at the tier target.

| Tier | Base price | Kyber on top | Astatine on top |
| ---- | ---------- | ------------ | --------------- |
| 1    | 600        | –            | –               |
| 2    | 2,400      | –            | –               |
| 3    | 10,000     | –            | –               |
| 4    | 56,000     | 10%          | –               |
| 5    | 224,000    | 10%          | 5%              |

Tier 3 no longer costs Kyber.

**Resource profiles:** This is how the sum is distributed among the basic resources.

| Column      | Carbon | Titanium | Hydrogenium |
| ----------- | ------ | -------- | ----------- |
| Mining      | 50%    | 30%      | 20%         |
| Sensors     | 20%    | 35%      | 45%         |
| Engineering | 45%    | 40%      | 15%         |
| Military    | 25%    | 50%      | 25%         |

**Weights within a tier:**

| Weight | Research                                                    |
| ------ | ----------------------------------------------------------- |
| 2      | Colony Logistics, Research Network                          |
| 1.5    | Parallel Construction, Parallel Shipyards                   |
| 1.25   | Warp Drive                                                  |
| 1      | all value lines, Spectral, Deep Spectral, Long Range Survey |
| 0.75   | Auto Reroute, Signature Analysis, Autonomous Fleet          |
| 0.5    | Linked Alliance Scanner, Frontier Charter                   |

**Level factor:**

- Value lines in tiers 1–3: ×2 per level, so L5 = 16 × L1.
- Value lines in tiers 4–5 (Deep Core Drilling, Fleet Coordination, Siege Doctrine): ×1.41 per level, so L5 = 4 × L1.
- Nanite Assembly: ×1.3 per level, so L5 ≈ 2.9 × L1, at 5% instead of 4% per level. Every level pays for itself with the home and 2–4 colonies that are upgraded to
  level 15 (L1–L3 from 1.8–3.0, L5 from 5 stations). It does not have to be worthwhile on the home station alone.
- Parallel Construction and Parallel Shipyards: two levels, ×1 and ×4.
- All other abilities have exactly one level.

## Result

The Warehouse that fits the largest single resource is given in parentheses. The storage check below verifies this.

| Research                    | Tier | L1            | L2          | L3      | L4          | L5            |
| --------------------------- | ---- | ------------- | ----------- | ------- | ----------- | ------------- |
| Value line tier 1           | 1    | 600 (W1)      | 1,200       | 2,400   | 4,800       | 9,600 (W1)    |
| Value line tier 2           | 2    | 2,400 (W1)    | 4,800       | 9,600   | 19,000 (W3) | 38,000 (W5)   |
| Parallel Shipyards          | 2    | 3,600 (W1)    | 14,400 (W3) |         |             |               |
| Spectral, Long Range Survey | 2    | 2,400 (W1)    |             |         |             |               |
| Linked Alliance Scanner     | 3    | 5,000 (W1)    |             |         |             |               |
| Auto Reroute, Signature     | 3    | 7,500 (W1)    |             |         |             |               |
| Colony Logistics            | 3    | 20,000 (W3)   |             |         |             |               |
| Parallel Construction       | 3    | 15,000 (W2)   | 60,000 (W6) |         |             |               |
| Research Network            | 3    | 20,000 (W3)   |             |         |             |               |
| Damage Control              | 3    | 10,000 (W2)   |             |         |             |               |
| Deep Core Drilling          | 4    | 56,000 (W6)   | 79,000      | 112,000 | 158,000     | 224,000 (W10) |
| Deep Spectral Analysis      | 4    | 56,000 (W6)   |             |         |             |               |
| Warp Drive                  | 4    | 70,000 (W6)   |             |         |             |               |
| Autonomous Fleet            | 5    | 168,000 (W9)  |             |         |             |               |
| Frontier Charter (L8: W14)  | 5    | 112,000 (W8)  | 158,000     | 224,000 | 317,000     | 448,000       |
| Nanite Assembly             | 5    | 224,000 (W10) | 291,000     | 379,000 | 492,000     | 640,000 (W13) |
| Fleet Coordination          | 4    | 56,000 (W6)   | 79,000      | 112,000 | 158,000     | 224,000 (W10) |
| Siege Doctrine              | 5    | 224,000 (W10) | 317,000     | 448,000 | 634,000     | 896,000 (W14) |
| Structural Reinforcement    | 4    | 56,000 (W6)   |             |         |             |               |
| Prefab Colonies             | 4    | 56,000 (W6)   |             |         |             |               |

## Levels and effect

- **Value lines have 5 instead of 10 levels** and double the effect per level. The maximum stays the same, e.g. Weapons 5 × 10% instead of 10 × 5%.
- **Colony Logistics** has one level. It unlocks colonies and the Settler and allows up to 2 colonies.
- **Frontier Charter** is a value line with 8 levels (weight 0.5, ×√2), every level gives one more colony up to 10; level 8 costs 1,267,000 (W14). It requires Colony
  Logistics instead of Colony Logistics 3.
- **Long Range Survey** unlocks expeditions. Their number is no longer limited, there is no upgrade for it.
- **Warp Drive** becomes tier 4 (lab 8). The requirement Ion Propulsion 4 becomes 2.
- **Research Network** becomes tier 3 (weight 2, Construction Robotics 3, lab 6).
- **Parallel Shipyards** (Engineering T2, two levels, Shipyard 5 and 10, Construction Robotics 1 and 2) gives one production slot each. The Shipyard itself no longer gives slots.
- **Hardened Storage** (Extraction T2, value line, Cargo Compression 1, Warehouse 3): +20% storage and protected stock per level.
- **Military:** Damage Control (T3, Shields 2) lowers integrity damage by 40%; Fleet Coordination becomes T4; Siege Doctrine (T5, Weapons 4, Damage Control) +10% bomber
  damage per level.
- **Structural Reinforcement** (Military T4, Damage Control): maximum integrity 125. Siege 5 needs 3 waves again instead of 2, without research 4 instead of 3; Siege 1
  and Siege 5 against Damage Control one wave more each. 125 fits the rough steps of 25 that others see.
- **Prefab Colonies** (Engineering T4, Colony Logistics and Construction Robotics 3): new colonies start with all buildings at level 5. This saves around 30,000 per
  colony and is worthwhile from the second one. Prebuilt levels count towards the debris at a destruction (known-limit).

## Requirements

Rule: new level = ⌈old level / 2⌉. This applies to all requirements on value lines in research, ships (`spacecrafts.ts`) and defense (`defense.ts`).

| What                   | Today                                                 | New         |
| ---------------------- | ----------------------------------------------------- | ----------- |
| Deep Core Drilling     | Extraction Algorithms 6                               | 3           |
| Deep Spectral Analysis | Sensor Arrays 6                                       | 3           |
| Nanite Assembly        | Construction Robotics 8                               | 4           |
| Fleet Coordination     | Weapons 6, Armor 6 (Shields 4)                        | 3, 3 (2)    |
| Nova                   | Armor 6 (Shields 4)                                   | 3 (2)       |
| Horus                  | Weapons 8, Armor 8, Shields 5                         | 4, 4, 3     |
| Reaper                 | Weapons 10, Armor 10, Shields 8 (Fabrication Lines 6) | 5, 5, 4 (3) |
| Reclaimer              | Cargo Compression 6                                   | 3           |
| Warp Drive             | Ion Propulsion 4                                      | 2           |

Some levels coincide as a result. This is accepted:

- Merlin and Comet both need Weapons 1.
- Guardian Cannon and Javelin both need Weapons 2.

**Spectral Analysis requires Scanner 5** instead of 3.

## Duration

- **Duration = base minutes × 1.5^(level−1) × (1 − 4% × (lab−1)).** Today every lab level takes off 2%.
- **Base minutes** per tier: 10 / 30 / 180 / 580 / 1,400. Multi-level research starts at 20 / 360 / 720 in tiers 2, 4 and 5.
- At the lab that opens a tier, level 1 thus takes 10 min, 28 min, 2.5 h, 7 h and 14 h; multi-level 18 min, 4.3 h and 7.2 h.

## Scanner and Kyber

- **Scanner range:** `1000 + min(L−1, 4) × 500 + max(L−5, 0) × 200`. Today it rises by 500 per level only up to level 4. The range is therefore 300 larger from scanner 5,
  for all visibility rules and for the alliance coverage. `docs/scanner-visibility.md` must be adjusted.
- **Kyber from building level 6 instead of 5:** In `unlocksAtLevel` 5 becomes 6, for Core, Hangar and Laboratory (`buildings.ts`) and for the Guardian Cannon
  (`defense.ts`). `baseAmount` stays, so level 6 costs as much Kyber as today. The comment at the Laboratory must be adjusted.
- With this, 66% of the starting slots see a Kyber field when Spectral Analysis is unlocked. Today it is 26%. With scanner 7 and Sensor Arrays 3 it is 100%. A spawn rule
  that guarantees Kyber is not planned.

## Adjusting tests

These tests depend on values that change:

- **Research tree, costs, durations, levels:** `apps/api/test/unit/research-tree.test.ts`, `apps/api/test/integration/queue.behavior.test.ts`,
  `apps/api/test/integration/virtual-economy-time.behavior.test.ts`, `apps/api/test/integration/research-effects.behavior.test.ts`.
- **Value lines to 5 levels:** `apps/api/test/unit/goal-driven.test.ts`, `apps/api/test/unit/station-capacity.test.ts`,
  `apps/api/test/integration/bot.behavior.test.ts`.
- **Scanner curve and Spectral from scanner 5:** `apps/api/test/unit/scanner-visibility.test.ts`,
  `apps/api/test/integration/scanner-visibility.behavior.test.ts`, `apps/api/test/integration/wrecks.behavior.test.ts`,
  `apps/api/test/integration/resource-search.behavior.test.ts`, `apps/api/test/integration/mining-preview-trips.api.test.ts`.
- **Kyber from building level 6:** `apps/api/test/integration/building-effects.behavior.test.ts`, `apps/api/test/unit/station-integrity.test.ts`.
- **Colonies (one level, 3 and 10) and expeditions without a limit:** `apps/api/test/integration/world-mission.behavior.test.ts`,
  `apps/api/test/integration/station-destruction.behavior.test.ts`, `apps/api/test/integration/spawn-slots.api.test.ts`,
  `apps/api/test/integration/contract.api.test.ts`.
- **Warp in tier 4:** `apps/api/test/integration/warp.behavior.test.ts`, `apps/api/test/integration/virtual-travel-time.behavior.test.ts`.
- **Playtest:** `apps/api/test/unit/playtest-softlocks.test.ts`, `apps/api/test/unit/playtest-aggregator.test.ts`,
  `apps/api/test/unit/playtest-collector.test.ts`.

The list comes from a text search. `npm run verify` shows whether further tests are affected.

**A new check:** Every single resource of a research bill fits into the Warehouse from the table above.

## Afterwards

- **Bot goals:** check `services/bot/goals` for hard-coded levels above 5.
- **Playtest:** run `npm run playtest` and create a new baseline. The targets in hours since the start:

  | Milestone              | Target    |
  | ---------------------- | --------- |
  | First research         | ≤ 1 h     |
  | Spectral Analysis      | 6–12 h    |
  | First tier 3 (colony)  | 30–48 h   |
  | First tier 4           | 120–200 h |
  | First tier 5           | 400–600 h |
  | One value line at max. | ≈ 300 h   |

  The playtest also checks the fleet assumptions behind the base prices for tiers 3–5.

- **If tier 5 is too expensive:** The tier 5 lines grow ×1.3 instead of ×1.41. Then L5 costs 640,000 and fits into W13.
