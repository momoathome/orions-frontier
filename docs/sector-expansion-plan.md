# Implementation plan: sectors, station slots, expedition and colony

Status: implemented following the [spec](./sector-expansion.md).

## Way of working: Red → Green → Refactor

Every step is a cycle:

1. **Red:** write exactly one focused test and run it. It must fail for the expected reason (wrong value,
   missing function), not because of typos or setup.
2. **Green:** the smallest change that makes the test green. Nothing for later steps.
3. **Refactor:** clean up while the tests are green. Above all delete old code that the spec abolishes.
   Afterwards all tests of the area must stay green.

Rules:

- A test that is green immediately secures existing behavior. It stays as a regression test. So that it is
  not falsely green, break the implementation briefly once and see red.
- An existing test that checks an abolished rule is rewritten in the red step, not deleted only in the
  refactor.
- Commit after every green cycle including the refactor, never a red state.
- At the end of every slice: `npm run check`, the tests of the slice, then `npm run verify` (AGENTS.md: new
  mechanic).

Test commands:

| Level       | Command                                                            |
| ----------- | ------------------------------------------------------------------ |
| API unit    | `npm run test:unit --workspace @orions-frontier/api`               |
| API integr. | `npm run test:integration` (Docker, PostgreSQL)                    |
| Frontend    | `npm run test:unit --workspace @orions-frontier/frontend` (Vitest) |
| E2E         | `npm run test:e2e`                                                 |
| Single file | `node --import tsx --test apps/api/test/unit/sector-gen.test.ts`   |

## Slice 1: one sector type and station slots

Spec §1, §2, §8. New unit file `apps/api/test/unit/sector-gen.test.ts`.

**1.1 Number of fields from the seed**

- Red: For many coordinates `generateSector` returns 3, 4 or 5 fields with 12 asteroids each and 48, 40 or
  30 background asteroids. The same seed returns the same result. All three field counts occur.
- Green: number of fields from the sector RNG, `DISTRIBUTION` in `world-config.ts` as a table by number of
  fields instead of by role.
- Refactor: remove the parameter `role` from `generateSector`.

**1.2 Rare focus**

- Red: Over a fixed grid of coordinates 20–30% of the sectors have a focus, kind by
  `rareResourceForSector`. No sector with `|x|, |y| <= INITIAL_SECTOR_RADIUS` has one.
- Green: roll from the sector RNG, exception for the starting world.
- Refactor: none expected.

**1.3 6–8 slots with room for the starter pocket**

- Red: Every sector has 6–8 slots inside the sector border, deterministically. No field or background
  asteroid lies closer than `STARTER_POCKET.MAX_DIST + ASTEROID_MIN_DISTANCE` to a slot. Slots keep a
  distance from each other. Second test: `generateStarterPocket` finds its 5 asteroids at every slot.
- Green: `generateSpawnSlots` rewritten. Place slots first (candidates close to field centers, check
  clearance), then background and fields around them with the existing `isOutsideSpawnZones`.
- Refactor: remove the grid for settlement and `return []` for Frontier.

**1.4 Schema and world**

- Red (integration, `world-generation.behavior.test.ts`): `ensureSector` creates 6–8 free slots for every
  sector. The two old tests on settlement slots and Frontier conversion are replaced by this one.
- Green: migration `0026_sector_slots.sql` with journal entry and schema export in
  `lib/db/schema/index.ts`:
  - remove `sectors.role` and `sectors_role_idx`;
  - remove `spawn_slots.slot_type`;
  - add `spawn_slots.reserved_by_mission_id` (uuid, nullable, reference to `world_missions`) for §2 and
    slice 4;
  - the migration discards existing world and player data (spec §8).
- Refactor: delete `settleFrontierSector`, `settleFrontier` in the sector repository, `SectorRole`,
  `KnownSector.role`, roles in `world-checksum.ts` and `world-report.ts`. `openNextSettlementSector` becomes
  `openSectorNearCenter`. `STATION_CAPACITY` and `BOTS_PER_SETTLEMENT` stay until slice 2.

Check: `npm run world:report` on a fresh world, visual inspection on the map.

## Slice 2: starting slot choice and bots

Spec §3, §4.

**2.1 Free slots with preselection**

- Red (API test): `GET /world/spawn-slots` returns all free slots for a player without a station and marks the
  slot nearest to the center as the preselection. Occupied and reserved slots are not free.
- Green: route, service in `services/map`, repository query, payload in `packages/shared`.

**2.2 Founding on the chosen slot**

- Red (integration, `write-concurrency.behavior.test.ts`): Two new players found on the same slot at the same
  time. Exactly one succeeds, the other gets `CONFLICT`, and exactly one starter pocket is created.
- Green: `POST /stations` optionally takes `slotId`. `createStation` locks this slot with `FOR UPDATE` if it
  is free and not reserved. Without `slotId` the preselection applies so that playtest and fixtures keep
  working.
- Refactor: `findFreeSpawnSlotForUpdate` uses the same query as 2.1.

**2.3 No free slot**

- Red: If all slots are occupied, the founding opens a new sector next to a known one, as close to the center
  as possible, and the player lands there.
- Green: call `openSectorNearCenter` from 1.4 in the fallback.

**2.4 No advantage in the starting view**

- Red (integration, `scanner-visibility.behavior.test.ts`): A player without a station gets no asteroid
  details, no debris and no fleets from `GET /world/chunks` and `GET /world/trips`.
- Expectation: This is probably green already (no station means no coverage). The test stays as a safeguard and
  is checked red once by breaking the implementation.

**2.5 Bots per new player**

- Red (integration, `world-generation.behavior.test.ts`):
  - A new player in a sector with enough free slots creates 1–2 bots in the same sector, the number
    deterministic from world seed and user ID.
  - With one free slot left, at most 1 bot is created, without a free slot none, and no sector opens.
  - Founding by colony or restart after a loss creates no bot.
- Green: change `seedBotsForSector` in `services/bot/provision.ts` to free slots of the sector. The call stays
  in `post-station.ts`, only for a first founding.
- Refactor: delete `BOTS_PER_SETTLEMENT`, `STATION_CAPACITY`, bot slot queries in the sector repository and
  `seedBotsForOccupiedSectors` if unused. Check the playtest population (`playtest-population.test.ts`).

**2.6 Frontend: choose the starting slot**

- Red (Vitest): a pure function for the starting view, such as `pickInitialSlot(slots)`, returns the
  preselection and falls back to the new preselection after a `CONFLICT`.
- Green: `FoundStationForm.vue` shows the map with slot markers (shared layer, see 5.2), name and “Start here”.
- E2E: `smoke.e2e.ts` registers, chooses the preselected slot and sees the station.

## Slice 3: Voyager drone

Spec §5.

**3.1 The launch costs resources and ties up no ship**

- Red (integration, `world-mission.behavior.test.ts`): An expedition deducts 400 H, 150 C and 150 T, the ships
  of the station stay unchanged. With too few resources it is rejected and nothing changes.
- Green: `VOYAGER_DRONE` (cost, speed 150) in `game-config`. `startExpedition` deducts the cost in the
  transaction instead of calling `lockAvailableShip`. Migration `0027_one_way_missions.sql`: remove
  `world_missions.station_spacecraft_id`, both missions are one-way.

**3.2 One-way and idempotent**

- Red: On arrival the sector is created exactly once, the mission ends with `arrived` and has no return flight.
  Change the existing test “simultaneous expeditions” to drones.
- Green: `reachExpeditionTarget` sets `arrived`.
- Refactor: the status `returning` and the return flight path are dropped if nobody else uses them.

**3.3 Limit**

- Red: With Frontier Charter 0 the second simultaneous drone is rejected. After the arrival of the first one,
  one is allowed again.
- Green: `worldMissionLimits` counts flying expeditions, presumably already. Otherwise adjust.

**3.4 Bots**

- Red (`goal-driven.test.ts` and `world-mission.behavior.test.ts`): The exploration goal of the bot no longer
  needs a free ship but the cost of the drone.
- Green: `generateExploreSectorCandidate` and `stepExploreSector` in `bot/goals/expansion.ts`.
- Refactor: delete `hasAvailableMissionShip` and `prepareMobileSupportShip` if only the colony still needs
  them.

## Slice 4: colony ship

Spec §6.

**4.1 Ship and unlock**

- Red (integration, `building-effects.behavior.test.ts` or `research-effects`): `settler` cannot be built
  without Colony Logistics 1 or without Shipyard 4, with both it can.
- Green: `settler` with role `colony` and the values from the spec in `spacecrafts.ts`. Role `colony` in the
  shared types. Combat, mining and salvage ignore the role (run the tests of these areas).

**4.2 Launch: slot, cargo, reservation**

- Red, one test each:
  - Cargo is deducted atomically, one `settler` is used up, the slot is reserved.
  - Less than the minimum cargo (250 C, 300 T, 275 H) is rejected.
  - More than 2,000 cargo or more than the stock is rejected. In both cases nothing changes.
  - Without a free `settler` it is rejected.
- Green: `startColonization` takes `slotId` and `cargo`. Lock the slot with `FOR UPDATE` and set
  `reserved_by_mission_id`. Migration `0028_colony_cargo.sql`: `world_missions.target_slot_id` and cargo
  columns (one per resource, like `station_resources`). Derive `MIN_COLONY_CARGO` in `game-config` from
  `INITIAL_RESOURCES` so that the two do not drift apart.
- Refactor: delete `findColonyPosition`, `hasColonyPosition`, the random position and `targetX/targetY` for
  colonies.

**4.3 Race for the same slot**

- Red (`write-concurrency.behavior.test.ts`): Two colony ships launch to the same slot at the same time. Exactly
  one launches, for the other cargo and ship stay at home. Replace the existing test “active colonization
  missions reserve their target position”.
- Green: follows from 4.2. Otherwise correct the lock order.

**4.4 Arrival**

- Red: The station is created on the slot with exactly the cargo as its stock (capped by the storage), without
  ships. The slot is occupied, the reservation deleted. The existing test “colonization transfers a miner” is
  rewritten.
- Green: `foundColony` with cargo instead of an empty stock and without a miner transfer.

**4.5 Origin destroyed**

- Red: If the origin station is destroyed during the flight (`destroyedAt` set), the colony is created anyway.
- Expectation: Probably green, because a destruction only sets `destroyedAt` and triggers no deletion (the
  cascade on `origin_station_id` does not apply). Check red once.

**4.6 No rising costs**

- Red: Turn the test “a colony in flight raises the price of the next one” around. The second colony costs only
  one more ship, the station limit still applies.
- Green and refactor: delete `COLONIZATION_COST`, `calculateColonizationCost` and
  `FrontierResponse.colonization.cost`, and with them the callers in bot goals and frontend.

**4.7 Bots colonize**

- Red (`goal-driven.test.ts`, then “bot expedition and colonization use the same travel and resource rules”):
  The bot builds a `settler`, chooses a free slot close to a field and sends the minimum cargo through the same
  service.
- Green: `colonizationCost` and `canAffordColony` in `expansion.ts` calculate ship price plus minimum cargo.
  `stepEstablishColony` first builds the ship and then passes `slotId` and cargo.
- Refactor: delete `prepareMobileSupportShip` and miner preparation for colonies.

## Slice 5: map

Spec §7.

**5.1 Sectors and slots in the world API**

- Red (API test): `GET /world/sectors` returns all known sectors with borders, their slots with state (free,
  reserved, occupied) and the ring of unknown neighbors. There are no mission IDs or owners of reserved slots.
- Green: payload in `shared`, service in `services/map`. Afterwards `GET /world/frontier` returns only the
  limits.

**5.2 Layers on the map**

- Red (Vitest): pure helpers, such as `sectorBounds(sector)` and `slotMarkerState(slot)`, and the prefilling of
  the loading modal: `defaultColonyCargo()` yields the minimum cargo, `validateColonyCargo` reports too little,
  too much cargo and missing stock.
- Green: `SectorLayer` (borders, nebula tile with drone click) and `SlotLayer` in `features/map/world`,
  registered in the `WorldRenderer` like the other layers. Modal “Found colony” with flight time, cargo and
  errors from the server.
- Refactor: remove the lists in `FrontierTab.vue`, only running missions stay.
- E2E: extend `smoke.e2e.ts` by launching a drone and opening the colony modal, as far as possible without long
  waiting.

Optional, without extra effort: mark the target station of an incoming attack through `SlotLayer` or
`StationLayer` (backlog item 1).

## Completion

- Bring `docs/world-generation.md`, `docs/scanner-visibility.md` (section Frontier) and `docs/research.md` up to
  date. Set the spec to “implemented”.
- `npm run verify`.
- Then `npm run playtest:baseline` (72 h) as backlog item 3. Measure: time to the second and third station,
  drones per bot, share of colonies with the minimum cargo and newly opened sectors.

## Deviations

State after the implementation, compared with spec and plan:

- Slices 3 and 4 share one migration (`0027`) and one commit so that the bots are not left without an expansion
  path between the slices.
- The cargo is stored as `jsonb` on `world_missions`. The reservation is `target_slot_id` with a partial unique
  index, not a column on the slot.
- The drone is not a spacecraft but a mission vehicle (`missionCraft`, role `drone`). Drone and Settler have their
  own images (`voyager.webp`, `settler.webp`).
- The rule “one station per account and sector” remains; the spec does not name it.
- The bot miner reserve for expansion and the redirecting of missions on the loss of a station are dropped because
  colonies no longer need a miner and missions fly on.
- The balance check of the starting world allows up to 25 days of reference reserves (tighter before).
- The choice of the starting slot is an SVG minimap, not the Pixi map. `GET /world/spawn-slots` opens a sector if
  no slot is free (a read with a write effect). The admin seed creates bots.
- Map: The colony modal has no ship choice because there is only the Settler. The attack marker (backlog item 1)
  was added only later. `/world/frontier` still returns targets, the Frontier tab uses only the limits.
  `getKnownSectors` stays for the bots.
- The smoke E2E test is not extended: click targets on the canvas depend on the world layout. The modals were
  checked in the browser.
- Red → Green was not test-first throughout; some tests were written along with the code.

## Risks

- Slice 1 breaks many fixtures in `test/helpers/fixtures.ts` that set roles or slot types. Adjust them in the same
  cycle.
- If slots with room for the starter pocket do not fit reliably with 5 fields, the test in 1.3 decides. Then place
  slots first and let the fields move aside, do not lower the number of fields.
- In slices 3 and 4 the bots lose their expansion path until 3.4 and 4.7 are finished. Within the slice, do not
  commit before the bot test is green again.
