# Implementation plan: resource reserves in the sector

Status: implemented on 2026-12-04 with decisions A–C, see [Decisions](#decisions). Way of working, test commands and
commit rules as in the [sector plan](./sector-expansion-plan.md#way-of-working-red--green--refactor).

## Problem

A sector holds 1.9 million resources on average for 6–8 stations. If each asteroid is divided among all slots that reach
it within 6,000, a median of 267,000 remains per slot (at least 137,000), of which 4,000 Kyber and 3,000 Astatine. All
buildings at level 10 alone cost 379,000, of which 18,000 Kyber.

Rare resources are additionally three times scarcer than basic resources: the costs demand 7–9% Kyber and Astatine, the
map supplies 2.8%.

The Kyber rule of 3 December (one small Kyber asteroid within 3,000 of every slot) applies only to sectors created after
it and brings about 3,000 Kyber. It does not solve the problem.

## Target A

**The home sector carries every station of a fully occupied sector to:** all buildings and the defense at level 12,
research tiers 1–3 complete and half of tier 4. Everything beyond comes from colonies, new sectors and later the meteor
shower (backlog 7).

| Need per station     | Total      | Kyber                          | Astatine |
| -------------------- | ---------- | ------------------------------ | -------- |
| Buildings 12         | 930,000    | 52k                            | 13k      |
| Defense 12           | 123,000    | 4k                             | 2k       |
| Research tiers 1–3   | 521,000    | –                              | –        |
| Research half tier 4 | 978,000    | 89k                            | –        |
| **Target A**         | **2.55 M** | **145k** (after slice 2: 131k) | **15k**  |

That is about nine times today's amount.

## Result of the simulation

Six seeds (`orions-frontier-v8`, `alpha` … `echo`), slots of the 3×3 starting world, asteroids from 5×5 sectors, each
asteroid divided by all slots that reach it within 6,000.

|                             | Today       | New             |
| --------------------------- | ----------- | --------------- |
| Reserves per sector         | 1.92 M      | 17.7 M          |
| Asteroids per sector        | 93          | 91              |
| Share of Kyber and Astatine | 2.8%        | 8.5%            |
| Per slot, median (min.)     | 267k (137k) | 2.54 M (1.53 M) |
| Kyber per slot              | 4k (2k)     | 134k (66k)      |
| Astatine per slot           | 3k (1k)     | 76k (21k)       |
| Reserves in large / massive | 30% / 39%   | 67% / 30%       |

The median hits target A, the weakest slot reaches 60%. The number of asteroids stays the same; the growth comes from
larger asteroids.

## Slice 1: generator (option 4)

All values in `apps/api/src/lib/world-config.ts`:

| Value                              | Today            | New                                                         |
| ---------------------------------- | ---------------- | ----------------------------------------------------------- |
| `FIELD_SIZE_WEIGHTS`               | 40 / 35 / 20 / 5 | 15 / 25 / 50 / 10                                           |
| `ASTEROID_RESOURCE_AMOUNT.large`   | 45,000–84,000    | 400,000–600,000                                             |
| `ASTEROID_RESOURCE_AMOUNT.massive` | 240,000–420,000  | 1,000,000–1,600,000                                         |
| `BACKGROUND_SIZE_WEIGHTS`          | 80 / 20 / 0 / 0  | 60 / 40 / 0 / 0                                             |
| `RARE_FIELD_SIZE_WEIGHTS`          | 70 / 30 / 0 / 0  | 30 / 40 / 30 / 0                                            |
| `SLOT_KYBER_SIZE_WEIGHTS`          | small            | medium                                                      |
| new `FIELD_SECONDARY_RESOURCES`    | –                | Carbon 20, Titanium 20, Hydrogenium 20, Kyber 6, Astatine 2 |

(Size weights in the order small / medium / large / massive.)

- **Small and medium stay unchanged.** The starter pocket consists of them, so the early game does not change.
- **Rare resources as a secondary vein:** Fields still choose their main vein only from basic resources; secondary and
  trace veins come from `FIELD_SECONDARY_RESOURCES`. Massive asteroids still carry rare resources only as a trace vein
  (existing rule `majorPoolForSize`). The generator needs a second pool for this when calling `addAsteroid` for fields;
  background and corners stay as they are.
- **Massive only with Titan:** 30% of the reserves lie in massive asteroids that only the Titan mines. Without them
  target A can be reached to 70%; for the second half of target A the Titan becomes the tool.
- `world:report` gets `--supply`: the table above (reserves per sector and fair share per slot, also for Kyber and
  Astatine) over several seeds. The values were found with it, and later changes are checked with it.
- `docs/world-generation.md`: sections “Rare resources” and “Depletion and balance” with the new values; measure the
  baseline “3 to 9 days of reference reserves” anew.
- Red (unit): In the starting world of `DEV_WORLD_SEED` the fair share per slot is at least 2.3 million in the median and
  the share of rare resources above 6%. Existing tests in `sector-gen.test.ts` and `asteroid-gen.test.ts` keep running
  (starter pocket, no rare main or secondary vein in massive asteroids, Kyber at every slot).

## Slice 2: cost of rare resources (option 5)

From its unlock level, the rare share of the building costs grows only by ×1.4 per level instead of by the factor of the
building (1.45–1.6). The amount at the unlock level stays the same, the basic resources stay the same.

| All buildings to | Kyber today | Kyber new | Astatine today | Astatine new |
| ---------------- | ----------- | --------- | -------------- | ------------ |
| Level 12         | 52k         | 38k       | 13k            | 12k          |
| Level 15         | 205k        | 117k      | 85k            | 66k          |
| Level 20         | 1,873k      | 663k      | 867k           | 435k         |

- Implementation in `scaledUpgradeCosts` (`packages/game-config/src/upgrade-cost.ts`): optional `rareFactor` in
  `UpgradeCostConfig`, which only buildings set. Defense (6k Kyber in total up to level 15) and research stay unchanged.
- Target A then costs 131k Kyber; the median slot has 134k.
- Red (unit): Kyber cost of the Core at level 8 unchanged, at level 12 equal to `40 × 1.6^7 × 1.4^4`, rounded; the unit
  test “the next upgrade fits into storage” stays green.
- `docs/station-capacities.md` and `docs/research.md` only where they name Kyber amounts.

## Slice 3: wrecks (option 2)

Next to asteroids with 400,000+, freighters with 1,000–20,000 become meaningless. Wrecks remain a bonus, but one that is
worthwhile:

- Freighter amounts ×5 (small 5,000–15,000, medium 15,000–40,000, large 40,000–100,000).
- Ruin 100,000 instead of 20,000, megastructure 400,000 instead of 80,000; share of rare resources unchanged at 50%.
- Frequencies stay the same. For the starting world see decision B.
- Red: existing wreck tests with the new ranges; `world:report --seeds` shows the distribution.

## Slice 4: completion

- `npm run verify`, plus a playtest run (`compose.playtest.yaml`) with a comparison: do bots reach buildings 12 in the
  home sector without it running empty?
- Treat the existing world according to decision A.
- Status of this plan to “implemented”.

## Decisions

Confirmed on 2026-12-04.

- **A. Existing world:** New values apply only to newly created sectors. The dev world is set up anew as with the
  research costs, no data migration. A migration that rerolls untouched sectors is worthwhile only with real players.
- **B. Rare freighters in the starting world:** Until now only `normal` there. Now also `rare` and `very rare`, because
  otherwise the starting world has the worst Kyber situation.
- **C. Basic resource weights in fields:** Target A demands about twice as much Carbon and Titanium as Hydrogenium, the
  fields supply all three equally. This stays for now and is observed in the playtest; the warp drive needs Hydrogenium
  too.

## Readjustment after the visual check

On 2026-12-04 on the map: too dense, too close to the stations, too many large asteroids.

| Value                               | First cut                         | Readjusted                        |
| ----------------------------------- | --------------------------------- | --------------------------------- |
| `FIELD_SIZE_WEIGHTS`                | 15 / 25 / 50 / 10                 | 15 / 40 / 35 / 10                 |
| `ASTEROIDS_PER_FIELD`               | 12                                | 15                                |
| `BACKGROUND_BY_FIELD_COUNT`         | 48 / 40 / 30                      | 60 / 50 / 38                      |
| `ASTEROID_MIN_DISTANCE`             | 140                               | 200                               |
| Clouds / belts                      | 600–1,100 / 1,250–2,250 × 250–500 | 800–1,300 / 1,600–2,600 × 350–650 |
| new `CLEARANCE_RADIUS` around slots | 650                               | 800                               |
| Slot in front of the field edge     | 100–400                           | 300–650                           |
| new `SLOT_KYBER_MIN`                | one Kyber vein                    | 10,000 Kyber                      |

Result over six seeds: around 100 asteroids per sector (91 before), of which 40% medium and 17% large; the nearest
asteroid lies at least 800 from the slot. The fair share per slot is 1.9–2.5 million in the median. Over 50 seeds
`orions-frontier-v9-15` has the best distribution (median 2.49 million, weakest slot 1.96 million and 113k Kyber)
(`compose.yaml`).

## Layout V11: fields between the slots

On 2026-12-04 after the second visual check: large asteroids lay directly in the scanner circle, bots too close. Chosen
from 14 simulated layouts (sector 6k, 8k, 10k; large from scanner 3, 5 or 7):

| Value                  | Before                      | V11                                      |
| ---------------------- | --------------------------- | ---------------------------------------- |
| Sector                 | 6,000                       | 8,000                                    |
| Slots                  | 6–8, close to fields        | 6–9 (usually 7–8), placed first          |
| Distance between slots | 1,300                       | 2,200, also across the sector border     |
| Fields × asteroids     | 3–5 × 15                    | 6–8 × 18, between the slots              |
| Background             | 60 / 50 / 38                | 107 / 89 / 68                            |
| Field size by distance | 15 / 40 / 35 / 10 anywhere  | no large under 1,600, massive from 2,400 |
| Large / massive        | 400–600k / 1.0–1.6 M        | 0.9–1.3 M / 2.2–3.5 M                    |
| Corner fields          | radius 800, 6–10, 30% large | radius 1,100, 10–14, 10% large           |
| Rare per slot (3,000)  | 10k Kyber                   | 30k Kyber and 15k Astatine               |

Result over six seeds: no large asteroid within 1,500, about 2 within 2,000 and 5–6 within 3,000; nearest neighbor at
least 2,200 (1,300 before). Fair share per slot 2.3–3.0 million in the median, weakest slot 0.9–1.4 million; rare
resources 8–11% of the reserves. Large from scanner 5 and massive from 7 were rejected: the slots would have to be more
than 5,000 apart, otherwise the weakest slot gets almost nothing.

Over 50 seeds `orions-frontier-v10-20` has the strongest weakest slot (median 4.3 million, weakest slot 2.47 million and
103k Kyber).

## Size ladder, new target A and costs

On 2026-12-04: large with more than 1 million next to medium with 16,000 was a jump of ×67; miners stayed at one asteroid
for weeks, and on the map large and massive were hardly recognizable.

- **New target A:** buildings and defense 12, research tiers 1–3, without half of tier 4. Tier 4 and more come from
  colonies and new sectors.
- **Costs:** growth of the buildings −0.025 per level (Core 1.575, Shipyard, Scanner and Laboratory 1.475, Hangar 1.525,
  Warehouse 1.425), defense −0.02 (1.34–1.38), value research in tiers 1–3 ×1.8 instead of ×2 per level. Levels 1–8 stay
  almost the same (−9%), build times and rare resources stay unchanged.

  |         | Buildings 12 | Defense 12 | Research T1–3 | Target A   | Kyber |
  | ------- | ------------ | ---------- | ------------- | ---------- | ----- |
  | before  | 916k         | 124k       | 521k          | 1.56 M     | 41k   |
  | **new** | 795k         | 110k       | 423k          | **1.33 M** | 41k   |

- **Size ladder:** large 200,000–300,000, massive 500,000–800,000 (before 0.9–1.3 M and 2.2–3.5 M). 22 instead of 18
  asteroids per field, more large ones in the outer rings (65% and 85%).
- **Massive ones stand alone:** no longer in fields but 3–4 attempts per sector with a distance of 1,800 from slots, 2,400
  from other massive ones and 600 clearance; usually 1–2 per sector.
- **Map:** radius of large 48 instead of 36, massive 96 instead of 56 with a glow of its own, brighter in the overview.

Result over 50 seeds: about 24 large and 1–2 massive per sector; fair share per slot 1.26 million in the median (95% of
target A), Kyber 50–75k.

**After the visual check with the test account:** background halved (54 / 45 / 34) so that the fields between the slots
are readable as fields; slots at random points instead of densely packed (looked like a grid), in return 6–8 instead of
6–9 per sector, usually 6–7; the choice of the starting slot shows large and massive bigger. Over 50 seeds the fair share
per slot is now 1.33 million in the median (target A). `orions-frontier-v12-43` has the strongest weakest slot with enough
rare resources (median 1.64 million, weakest slot 1.05 million and 41k Kyber); dev runs on this seed (`compose.yaml`).

## Not in this plan

- **Transport between own stations (option 3):** a plan of its own directly afterwards. Colonies are the outposts; only
  the cargo flight that brings their stock to the main station is missing.
- Costs of research tier 5 and capital ships: lie beyond target A.
- Replenishment by meteor showers: backlog 7.
