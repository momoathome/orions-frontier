# Spec: sectors, station slots, expedition and colony

Status: implemented (deviations in the [implementation plan](./sector-expansion-plan.md#deviations)).
Basis: [design compass](./design-compass.md), backlog item “Rework colony and expedition”.

## Goal

The universe is theoretically infinite and grows only where players need it. Asteroids do not
regenerate. Whoever has mined out their surroundings explores new sectors and founds a station there.
The player flow:

1. Flights to the asteroids at home get longer, the fields run empty.
2. The player sends a Voyager drone into an unknown neighboring sector. The sector is created and
   discovered for everyone.
3. On the map they choose a free station slot close to a field.
4. They send a colony ship with cargo of their choice. On arrival the station is created with this
   cargo as its starting stock.
5. New players choose their starting slot from the same free slots.

## Not part of this spec

- asteroid replenishment or regeneration;
- richer sectors further out (all sectors follow the same rules);
- privileges for the discoverer of a sector;
- logistics between own stations.

## 1. One sector type

The roles `settlement` and `frontier` and the conversion between them are dropped. Every sector is
created with the same generator, deterministically from world seed and coordinates.

- **Fields:** 6, 7 or 8, chosen from the sector seed, with 22 asteroids each. The background depends on
  the number of fields: 6 → 54, 7 → 45, 8 → 34. At the time of the rework it was 3–5 fields with 12
  asteroids each.
- **Rare resources at the corners:** Every point where four sectors meet carries a rare field; the
  kind follows a checkerboard over the corners (even sum → Kyber, odd → Astatine). Every sector, also
  in the starting world, touches two Kyber and two Astatine corners. Details in
  [world generation](./world-generation.md#rare-resources).
- Size distributions and minimum distances stay as today.

## 2. Station slots

- Every sector gets **6–8 slots** when it is created, the number from the sector seed.
- Slots no longer have a type (`player`/`bot` is dropped). Every free slot is open to new players,
  colonists and bots.
- **The starter pocket has priority.** Around every slot enough room stays free for a starter pocket
  (`STARTER_POCKET.MAX_DIST` plus the minimum distance to fields and background). Within this limit,
  slots lie as close to fields as possible.
- A slot is **free**, **reserved** (a colony ship is on its way) or **occupied**. The reservation
  begins at launch and lasts until arrival. Two colonists cannot claim the same slot at the same time.
- If a station is destroyed, its slot is free again (as today).
- Slots and their state are public, like station positions. An occupied slot reveals only a station
  that is on the map anyway.

## 3. New players and restart

Registration and the restart after losing the last station already use the same path today
(`POST /stations`, `FoundStationForm`). This becomes a choice of the starting slot on the map:

- The system makes a **preselection**: the free slot closest to the center.
- The player sees the whole map with this preselection and can choose any other free slot.
- **No advantage from the starting view.** A player without a station has no scanner coverage. So they
  see only what everyone sees outside their coverage: stations with name, position and owner kind,
  asteroids only with position, size and kind, no debris and no fleets. Added to that is the score
  from the public ranking.
- The starter pocket is created only at the founding, so it is not visible before.
- If the chosen slot has been occupied in the meantime, the founding fails and the view reloads.
- If no slots are free any more, the system opens a new sector next to a known one, as close to the
  center as possible. Its slots appear in the view.

## 4. Bots

- New bots are created only with a new player: **1–2 per new player**, the number from the new
  player's seed.
- They are created only in the sector the new player chose as their starting place, and only on slots
  still free there. If fewer slots are free, correspondingly fewer or no bots are created. New bots
  open no sector.
- Expeditions and colonies create no new bots.
- Existing bots explore and colonize like players: the same drone, the same colony ship, the same
  slots and the same service. So bots also open new sectors.

## 5. Voyager drone (expedition)

- The station launches a drone for resources. It is not built in the Shipyard and ties up no ship.
- **One-way:** The drone flies to the center of the target sector. On arrival the sector is created
  idempotently and discovered for everyone. The drone does not return.
- As today, targets are only unknown neighboring sectors of known sectors.
- Long-Range Survey remains the requirement. The number of simultaneous drones is not limited.
- Starting values (playtest):

  | Value      | Starting value                                |
  | ---------- | --------------------------------------------- |
  | Base cost  | 800 Hydrogenium, 300 Carbon, 300 Titanium     |
  | Speed      | 150 (faster than any ship, Merlin has 120)    |
  | Build time | none, the costs are booked when it is started |

  Heavy on Hydrogenium so that the resource gets a purpose of its own.

- **Rising price** (`dronePrice`): every launch doubles the price of the account's next drone, across
  all its stations. Every 48 hours it halves again, down to the base cost; the timer starts with the
  first launch, and later launches do not restart it. From the sixth drone in a row on it also costs
  Kyber Crystal: 1,000, doubling too. So bursts stay possible, while in the long run each player
  opens about 15 sectors a month.

## 6. Colony ship

New ship role `colony`. One ship to start with, built in the Shipyard.

- The **colonization costs are part of the ship price** and do not rise with the number of stations.
  `calculateColonizationCost` and the factor 1.5 are dropped. The limit remains the station limit from
  research (Colony Logistics, Frontier Charter).
- When sending it, the player chooses a free slot in a known sector and the **cargo**: which resources
  in which amount, up to the ship's cargo hold. The cargo is deducted from the storage of the origin
  station in the same transaction.
- The **minimum cargo** is the starting stock of a new station at registration (`INITIAL_RESOURCES`:
  250 Carbon, 300 Titanium, 275 Hydrogenium). The loading modal is prefilled with it, the server
  rejects less. This way every colony can build its first Mole and does not get stuck.
- On arrival the station is created on the slot with starting buildings as today. Its starting stock
  is exactly the cargo, capped by the storage of the new station. The ship is used up. The colony gets
  no further ships; it builds its first miner from the cargo.
- **One station per player and sector.** The map shows the other free slots of a sector with an own
  station, or an own settler on its way, in gray; the launch window names the reason.
- **Recall:** The owner can turn the ship back until it arrives. Ship and cargo fly home from where
  they are and take as long as they were out; cargo without room in storage is lost. The slot is free
  at once. Warp fuel is not refunded. Drones cannot be recalled.
- If the origin station is destroyed during the flight, the ship flies on and founds the colony. If it
  was already recalled, it heads for the nearest own station like any other ship.
- Bombers and combat ships cannot intercept the colony ship on the way (no combat on trips, as today).
- Starting values (playtest):

  | Value      | Starting value                                  |
  | ---------- | ----------------------------------------------- |
  | Key, name  | `settler`, Settler                              |
  | Role       | `colony`                                        |
  | Attack     | 0                                               |
  | Defense    | 20                                              |
  | Cargo      | 5,000 (about 6 times the minimum cargo)         |
  | Speed      | 60 (slower than Mole and Titan)                 |
  | Crew       | 10                                              |
  | Build time | 1,800                                           |
  | Cost       | 8,000 Carbon, 8,000 Titanium, 3,000 Hydrogenium |
  | Unlock     | Colony Logistics 1, Shipyard 4                  |

  The costs match today's fee for the first colony. They fit into storage from Warehouse level 3, and
  in the playtest of 2026-10-29 the bots used them to found the second station after 31–52 hours. The
  cargo fits into the storage of a new station (Warehouse level 1: 5,000).

## 7. Map

- Sector borders are drawn. The ring of unknown neighboring sectors appears as a nebula tile, nothing
  else. A click launches the drone.
- Free slots are markers, visible from Colony Logistics. A click opens “Found colony” with flight time,
  ship choice and cargo, for new players “Start here”.
- The lists in the Frontier tab are dropped; running missions show at the bottom of the station overview.
- The map marks the target station of an incoming attack (backlog item 1) with the same marker logic,
  as far as that works without extra effort.

## 8. Recreating the world

There is only test data. The world is not migrated but created anew. The schema changes still get an
SQL migration with schema export (AGENTS.md) but may discard existing world and player data.

## Implementation

Order, each with `npm run verify`. The test steps are in the
[implementation plan](./sector-expansion-plan.md).

1. **Generator and slots** (sections 1, 2, 8): one sector type, random fields, rare corners, 6–8 slots
   with clearance for the starter pocket, migration and new world.
2. **Starting slot choice and bots** (sections 3, 4): preselection, choice on the map, bots per new
   player.
3. **Voyager drone** (section 5).
4. **Colony ship** (section 6): ship, cargo, reservation, founding, bots.
5. **Map** (section 7) and removal of the lists in the Frontier tab.

The new playtest follows after that (backlog item 3).

Affected places (selection): `lib/world-gen/sector-gen.ts`, `lib/world-config.ts` (`DISTRIBUTION`,
`STATION_CAPACITY`, `BOTS_PER_SETTLEMENT`), `services/map/sector.ts` (`settleFrontierSector`,
`openNextSettlementSector`), `services/station/station.ts` (`createStation`),
`services/missions/world-mission.ts`, `services/bot/provision.ts`, `bot/goals/expansion.ts`,
`game-config` (`spacecrafts.ts`, `resources.ts`), `shared` (sector role, payloads), `FrontierTab.vue`,
`FoundStationForm.vue`, a new map layer, one migration with schema export,
`docs/world-generation.md`.

## Acceptance criteria and tests

One focused test each:

- The same seed creates the same fields, the same rare corners and the same slots.
- Every slot leaves room for a complete starter pocket.
- Two colony ships to the same slot: exactly one launches, the other is rejected.
- Two new players on the same slot: exactly one founds there.
- The starting view of a player without a station returns neither resources and reserves of the
  asteroids nor debris or fleets.
- A new player creates 1–2 bots only on free slots of their sector; none if the sector is full.
  Expedition and colony create no new bots.
- Every sector, also in the starting world, touches two Kyber and two Astatine corners.
- A colony ship with less than the minimum cargo is rejected.
- A drone creates the sector exactly once and does not return.
- The colony ship deducts the cargo atomically; the colony starts with exactly this cargo.
- A colony is also created if the origin station was destroyed during the flight.
- A bot colonizes through the same service.

## Open for the playtest

- All values of the drone and the colony ship are starting values.
- Without rising colonization costs, only the station limit from research slows things down. The
  playtest measures whether the third station follows the second too quickly.
