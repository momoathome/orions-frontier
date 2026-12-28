# Implementation plan: stars, planets and wrecks

Status: plan for [wrecks and planets](./design-compass.md#wrecks-and-planets). Slices 1 (world scenery) and 2
(salvage on the mining path) are implemented. The map draws the star in code (`star-texture.ts`). Planets are
removed for now after the second visual check: too large, and it is open whether they fit the game philosophy.
Slices 3–5 (freighters, ruin, Ancient Gate, world report) are implemented. All nine wreck variants have painted
images ([plan for the map](./map-first-impression-plan.md), slice 4).

Every kind has three variants, chosen from the position of the wreck (`wreckVariant`, only appearance and hit
radius; same seed, same appearance, also after a reset of the world):

- freighters as a container ship, tanker or bulk carrier;
- ruins as a ring station (radius 200), cross outpost (150) or spindle habitat (260);
- megastructures as Ancient Gate (460), Derelict Ark (520, running light on the hull) or Dyson Fragment (480,
  tumbles slowly).

Deviations: The rare resource of a ruin is chosen at random, not by `rareResourceForSector`; the gate lies in 2%
of the sectors. Measurement over ten seeds with radius 8 (289 sectors): ~2 freighters per sector, classes
~70/23/5%, 17–36 ruins, 1–8 gates; the nearest ruin lies in ring 2–3, the nearest gate in ring 2–6. Admins find
wrecks through the admin menu of the map (`GET /admin/wrecks`, up to ring 12 from the seed); outside production a
click unlocks the sector (`POST /admin/sectors`), turns off the scanner and opens the wreck.

Way of working, test commands and commit rules as in the
[sector plan](./sector-expansion-plan.md#way-of-working-red--green--refactor): one red-green-refactor cycle per
step, at the end of every slice `npm run check`, the tests of the slice and `npm run verify`.

## Decisions before the start

Confirmed on 2026-11-27. These three points determine the plan.

1. **Salvagers are the role for wrecks and debris, and salvage works like mining.** A wreck and a combat debris
   field are both asteroids with a shape. New column `asteroids.kind`:
   `asteroid | debris | freighter | ruin | megastructure`, default `asteroid`. Salvagers are assigned, mine at
   their mining rate, deliver and fly again until the target is empty. The only thing they do not get is
   automatically flying on to the next target.
   - Finding in the code: Salvage was never aligned with today's mining. A salvage order picks up the cargo all at
     once on arrival, needs a new order per flight and never uses the mining rate of the Salvagers. The mining path
     can already handle Salvagers (`createAsteroidAssignment` checks no role), only the autonomy excludes them.
   - Rule in `canMineAsteroid`: `asteroid` only miners, all other shapes only Salvagers. It therefore applies in
     API, autonomy, bots and loading form at once.
   - Consequence: The separate salvage (`salvage_missions`, `services/combat/salvage.ts`, trip purpose `salvage`,
     `DebrisLayer`, bot goal for debris) is dropped. Combat and destruction create an asteroid `kind: 'debris'`
     instead of a debris field.
   - Dependency: `canMineAsteroid` is still uncommitted in the working directory. This change must land first.
2. **Stars and planets are public sector metadata** in a new column `sectors.features` (jsonb) and come with
   `GET /world/sectors`. Reason: Fields are not persisted, and generating the whole sector anew for every request
   would be expensive. The data is created in the same transaction as the sector in `ensureSector`.
3. **The shape is visible from afar, the class only with a scanner.** This matches today's rule: size visible,
   composition only when scanned. Unlike asteroids, wrecks show Kyber and Astatine even without research (decision
   after the first playtest).

## Slice 1: stars (appearance only)

New file `apps/api/src/lib/world-gen/sector-features.ts`, tests in `apps/api/test/unit/sector-gen.test.ts`. Style:
The star looks like the asteroids (semi-realistic 3D sphere, 128 px, soft shading). It glows nevertheless, because
the glow is created in code and not in the image.

**1.1 One star per 2×2 sector block**

- Implemented, adjusted after the first visual check: one star per sector lit up the map too fully. Now the block's
  own seed (`${worldSeed}:star:${bx}:${by}`) picks the sector with the star in a 2×2 block, regardless of which
  sector is created first. No double stars.
- Color and size belong together and are weighted: red small and common, orange and yellow medium, white and blue
  large and rare.
- The star keeps its distance from fields, corner clouds and starter pockets.

**1.2 Planets: removed for now**

- Tested first in empty space, then in the center of a field. Too dominant both times; whether planets fit the game
  philosophy is open. Until a decision the generator creates none.

**1.3 Persist and deliver**

- Migration `0031_sector_features.sql` (0030 is taken by `0030_bot_callsigns`):
  `features jsonb not null default '{}'`, schema export.
- Red (integration): `ensureSector` stores the features in the same transaction; `GET /world/sectors` returns
  `features` per sector. Extend `SectorMapResponse.sectors` in `packages/shared/src/world-mission.ts`, type
  `SectorFeatures` next to it.
- Green: `insertSectorIfAbsent` takes `features` along, the route passes them through. Stars are public, no
  filtering by scanner.
- `known-limit:` Sectors from before the migration have empty features until the world is recreated. Lift it if no
  recreation takes place before the first deploy.

**1.4 Frontend: star**

- `SectorLayer.ts` draws the star behind the asteroids from three parts:
  - Body: sprite `star.webp` tinted in the star color, size by `size`. The image is self-luminous: bright in the
    middle, darker edge, no light from the upper left.
  - Corona: narrow, bright `glowTexture` sprite, `blendMode: 'add'`, star color.
  - Halo: wide, faint `glowTexture` sprite, `blendMode: 'add'`. It keeps its screen size when zooming out and so
    stays visible as a landmark.
- Movement: the corona pulses slowly by a few percent, the body rotates barely noticeably. Both in the existing
  tick, no timer of its own.
- Placeholder until the image exists: a bright circle in the star color with the same glow.

**1.5 Check**

- Visual check in the browser at three zoom levels: the star can still be found when zoomed out and covers no
  asteroids or stations when zoomed in.

## Slice 2: salvage on the mining path

Affects around 68 files that know debris or salvage, many of them tests and playtest tools. At the end there is one
path less.

**2.1 Column and type**

- Migration `0028_asteroid_kind.sql`: `kind varchar(16) not null default 'asteroid'` with a check constraint, schema
  export. Implemented with `asteroid` and `debris`; slices 3 and 4 extend the check by their shapes.
- `AsteroidKind` in `packages/shared`; `VisibleAsteroid` and `GeneratedAsteroid` get `kind`. The map repository reads
  the column along.

**2.2 Who mines what**

- Red (unit, `packages/game-config`): `canMineAsteroid(key, size, kind)`: miners only at `asteroid` (massive still
  only Titan), Salvagers only at all other shapes.
- Green: add the parameter, adjust the four callers (`assignment.ts`, `autonomy.ts`, `bot/goals/shared.ts`,
  `AssignMinersForm.vue`). The autonomy keeps its role check: Salvagers fly home after an empty target.
- Red (integration): A miner is rejected at a debris asteroid, a Salvager at a normal asteroid.

**2.3 Combat and destruction create debris asteroids**

- Red (integration): After a combat with losses, an asteroid `kind: 'debris'` lies at the combat location with one
  vein per resource from the losses. The same after a destruction. The existing tests in `combat.behavior.test.ts`
  and `station-destruction.behavior.test.ts` are rewritten to this in the red step.
- Green: `createDebrisFromLosses` writes asteroid and veins instead of `debris_fields`. Size from the amount by the
  existing limits of `ASTEROID_RESOURCE_AMOUNT`.
- An empty debris asteroid is treated like an empty asteroid (`deleteAsteroid`).

**2.4 Salvagers mine in a loop**

- Red (integration): A Collector is assigned to a debris asteroid, mines at its mining rate, delivers and flies again
  until the target is empty; then it returns home. Second test: two players salvage the same target at the same time,
  the sum never exceeds the reserves.
- Green: should be green without new code; otherwise the smallest change in the mining path.

**2.5 Align Salvagers with miners**

- Today: A starting miner (Mole, cargo 100, 600/h) fills its cargo hold in 10 min, a Collector (250, 250/h) in 1 h, a
  Reclaimer (800, 1,000/h) in 48 min.
- Goal: a similar filling time to miners of the same tier. Starting values: Collector 1,500/h (10 min), Reclaimer
  4,000/h (12 min, comparable to Titan 400 / 1,600/h = 15 min). Change it in
  `packages/game-config/src/spacecrafts.ts` and add the target numbers in the design compass.
- A unit test ensures that every Salvager fills its cargo hold within 15 min at most.

**2.6 Delete the old salvage**

- Migration `0029_drop_salvage.sql`: drop `salvage_missions` and `debris_fields`, remove the trip purpose `salvage`
  from the enum. No data migration: there are no debris fields in the test system, and there is no deploy yet.
- Delete: `services/combat/salvage.ts`, repository `debris-fields.ts`, salvage routes, `DebrisLayer.ts`, salvage form
  in the frontend, salvage events in logbook and playtest tools. Check every place for a replacement in the mining
  path, do not just delete.

**2.7 Bots**

- Red: A bot with a Collector and a visible debris or wreck asteroid with a needed resource assigns the Collector
  through the mining assignment.
- Green: `bot/goals/salvage.ts` creates candidates from visible asteroids with a Salvager shape instead of from
  debris fields.

**2.8 Frontend**

- `AsteroidLayer.ts` draws debris asteroids with their own texture by `kind`. Until there is an image, today's debris
  marker stays as the appearance.
- The loading form offers only Salvagers at debris and wrecks, only miners at asteroids; this follows from
  `canMineAsteroid`.
- E2E: combat creates debris, the player assigns a Collector, the delivery arrives.

## Slice 3: freighter wrecks

Configuration in `apps/api/src/lib/world-config.ts` under `WRECKS`, tests in `apps/api/test/unit/sector-gen.test.ts`
and `asteroid-gen.test.ts`. Mining, rules and bots come from slice 2.

**3.1 0–4 freighters per sector**

- Red: Over a fixed grid of coordinates the number of freighters per sector is 0–4, all values occur. Freighters keep
  `ASTEROID_MIN_DISTANCE` from everything and the same distance from slots as background asteroids.
- Green: RNG stream of its own `${seed}:wrecks`, placement through the existing spatial grid.

**3.2 Size and content class**

- Red: Freighters have small ~1,000–3,000, medium ~3,000–8,000 or large ~8,000–20,000. Classes about 70/25/5 over many
  sectors:
  - normal: three veins Carbon, Titanium, Hydrogenium;
  - rare: one or both rare resources, plus basic resources, one is always missing;
  - very rare: only Kyber and Astatine.
- Red: In the starting world all freighters are normal.
- Green: veins through the existing `buildAsteroid` with their own split instead of the asteroid weights
  0.7/0.25/0.05, so that the third vein is not almost empty.

**3.3 Frontend**

- `AsteroidLayer.ts`: freighters use `wreck1–4.webp` (chosen from the ID as today) and rotate slowly. Glow by class
  from the scanned veins (`resourceColor`), neutral when unscanned. Until the images exist: asteroid texture with a
  gray tint.
- Vitest for the texture choice by `kind`.

## Slice 4: station ruin and megastructure

**4.1 A ruin clears its surroundings**

- Red: In about 9% of the sectors outside the starting world lies a ruin with ~20,000 (of which ~70% Kyber or Astatine
  by `rareResourceForSector`). No asteroid and no freighter lies closer than `WRECKS.RUIN_CLEAR_RADIUS` (starting value
  1,200). No station slot lies within this radius.
- Green: place the ruin after the slots, then discard field and background candidates within the radius, as with slots
  today.

**4.2 A megastructure thins out the sector**

- Red: In about 2% of the sectors outside the starting world lies a megastructure with ~80,000 (~70% rare). The sector
  has 1–2 fields and half the background. Ruin and megastructure never occur together.
- Green: roll before the number of fields in the `layoutRng` so that the number of fields can depend on it.
- Red: Slots still find their starter pocket (run the existing test over these sectors).

**4.3 Frontend**

- Ruin: sprite `ruin.webp`, faint veil of dust at the edge of the empty radius, a red warning light blinks.
- Megastructure: sprite `megastructure.webp` (512 px), pulsing glow, stays visible when zooming out as long as it lies
  inside the scanner.

## Slice 5: world report and playtest

- `apps/api/src/tools/world-report.ts` gets `--radius` and `--seeds`. Per seed it counts freighters by class, ruins and
  megastructures and outputs the distance of the nearest ruin and megastructure from the starting world in sectors.
- Playtest: ten seeds with radius 8. The goal is that an active player finds a ruin within reach of their drones in the
  first week. Then adjust the shares in `WRECKS` (1% for megastructures is considered rather too little).
- Run `npm run playtest:baseline` once afterwards and check whether bots salvage debris and wrecks.

## Slice 6: images

Runs parallel to slices 1–4 and blocks nothing, because every slice has a placeholder.

File names, sizes and prompts are in the [plan for the first impression of the map](./map-first-impression-plan.md),
slice 4. Stars are now drawn by code (`star-texture.ts`), they need no image.

## Slice 7: planets as a permanent source (postponed)

Postponed as long as planets are removed from slice 1. Decided: planets are permanent sources but give less than
asteroids. An ice planet supplies Hydrogenium, a rock planet Carbon, a lava planet Titanium. Work begins after slice 5;
before that a plan of its own with these key points:

- A minable planet is an asteroid with `kind: 'planet'` and one vein; the resource of the vein determines the
  appearance. So assignment, visibility and autonomy apply as with asteroids, mining is done with miners.
- The vein never runs empty: `claim.ts` deducts nothing for planets. This is a deliberate exception to “finite
  reserves” and goes into `docs/world-generation.md`.
- “Less” means: a lower mining rate per cycle, starting value 25% of the normal one. Check by playtest that a planet is
  never better than a full asteroid at the same distance.

## Not in this plan

- Public glow of a megastructure on the sector tile (decision after the playtest).
- Effect of stars on the game.
- Salvagers flying on autonomously to the next debris or wreck.
