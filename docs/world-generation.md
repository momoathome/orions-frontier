# World generation and the persistent Frontier

Status: one sector type with station slots, choice of the starting slot on the map, Voyager drone and
colony ship with cargo are implemented ([spec](./sector-expansion.md)). Further value changes need
real play histories.

The world is deterministic, persistent and shared. Asteroids have finite reserves and are not
replaced automatically. New resources come from exploration and further stations for now, not from
respawn or personal parallel worlds.

Sectors are containers for generation, object assignment, station slots and the global Frontier.
Their existence and their slots are public world metadata. Contents such as asteroid reserves, debris
fields and fleets are delivered, independently of that, only inside the scanner circles of own
stations ([visibility by object type](./scanner-visibility.md#visibility-by-object-type)).

## Starting world

A fresh world uses `INITIAL_SECTOR_RADIUS: 1` by default and so creates a connected area of `3 x 3`
sectors. A sector is `8,000 x 8,000` world units in size. Rare resources lie at the sector corners
there, as everywhere.

## Sectors and slots

There is one sector type. First, 6–8 station slots without a type (usually 6–7) are created at random
points, at least 2,200 from each other and 1,100 from the sector edge, so that slots of neighboring
sectors also keep the distance. If fewer than 6 fit, the sector rolls its slots again (up to eight
times); packing them more densely would look like a grid.

Then each sector gets 6, 7 or 8 fields of 22 asteroids each from its seed; the background depends on
the number of fields (6 → 54, 7 → 45, 8 → 34; thin, so that the fields are recognizable as fields).
Each field center is the best of 24 candidates: as far as possible from all slots and other fields.
Fields therefore lie between the slots. Clouds have a radius of 800–1,300, belts are 1,600–2,600 long
and 350–650 wide; asteroids keep a distance of 200 from each other.

The size of a field asteroid depends on the distance to the nearest slot (`FIELD_SIZE_BY_DISTANCE`):

| Distance    | small | medium | large |
| ----------- | ----- | ------ | ----- |
| under 1,600 | 45%   | 55%    | –     |
| 1,600–2,400 | 5%    | 30%    | 65%   |
| from 2,400  | –     | 15%    | 85%   |

So the starting circle contains only small and medium asteroids; large ones become visible from
scanner 3 (2,000). Massive asteroids stand on their own (`MASSIVE`): 3–4 attempts per sector, each at
least 1,800 from all slots, 2,400 from every other massive one (also across the sector border) and
with 600 of clearance that no other object enters. Usually 1–2 per sector are created. On the map,
large asteroids are twice the size of medium ones, massive ones four times and with a glow of their
own.

The sizes form a ladder: small 2,700–4,800, medium 12,000–21,000, large 200,000–300,000, massive
500,000–800,000 (only the Titan mines them). A large asteroid keeps 5 Moles busy for about two weeks,
10 Titans for two days. A sector thus has around 240 asteroids and about 9 million in reserves; for
the target see the [resource plan](./resource-supply-plan.md). Around every slot there is room for a
starter pocket (650); fields, background and wrecks keep a distance of 800 (`CLEARANCE_RADIUS`).

A slot is free, reserved (a colony ship is on its way) or occupied. Slots and their state are public;
a reservation reveals neither mission nor owner. The choice of the starting slot shows all slots, the
map (`GET /world/sectors`) shows free and reserved ones only with Colony Logistics. A destroyed
station frees its slot.

The starter pocket is created only when a new player founds a station and contains two Carbon, two
Titanium and one smaller Hydrogenium asteroid. After that these asteroids are public and follow the
normal mining rules. Colonies get no starter pocket.

New players choose their slot on the map; the free slot nearest to the center is preselected. If none
is free, the system transactionally opens a sector next to a known one, as close to the center as
possible. Simultaneous foundings must claim neither the same slot nor the same new sector twice.

With every new player, 1–2 bots are created (from the player's seed), only on free slots of their
sector. New bots open no sector; existing bots explore and colonize like players.

## Generator

The active generator has exactly one path:

1. determine sector borders and reserved station areas;
2. create a few resource-specific clouds and belts;
3. distribute a thin background;
4. ensure minimum distances with a spatial grid;
5. create asteroids with finite, size-dependent reserves and veins;
6. place scenery from its own seed streams: one star per block of 2×2 sectors (color and size
   weighted, red dwarfs common, blue giants rare). It reaches into no starter pocket. The scenery is
   public in `sectors.features` and has no gameplay effect.
7. place wrecks from their own streams (`WRECKS` in `world-config.ts`): 0–4 freighters per sector
   (small/medium/large, 5,000–100,000, contents normal/rare/very rare about 70/25/5, also in the
   starting world). Outside the starting world at most one landmark: a station ruin (~9%, ~100,000,
   50% rare), which clears its surroundings of 1,200, or an Ancient Gate (megastructure, ~2%,
   ~400,000), whose sector has only 2–3 fields and half the background. Wrecks are asteroids with
   their own `kind`; only Salvagers recover them, and they show and deliver all resources even
   without research. Astatine weighs only 0.4 of its share in wrecks (`ASTATINE_WEIGHT`), so it is
   never above the Kyber next to it; the largest vein is always the primary one.

Seed and coordinates determine the result completely. Personalities, alternative generator variants,
feature flags, legacy fallbacks and persisted field objects do not exist.

## Exploration

The camera creates no world. New sectors come only from the Voyager drone or, when no slot is free
any more, from the founding by a new player:

1. The map shows the unknown orthogonal neighbors of known sectors as a nebula tile.
2. A click launches a drone for resources (800 Hydrogenium, 300 Carbon, 300 Titanium; each launch
   doubles the next price, 48 hours halve it). It ties up no ship. This requires Long-Range Survey;
   the number of simultaneous drones is not limited.
3. On arrival the target sector is created idempotently and discovered for everyone. The drone does
   not return.

The uniqueness of `(sectorX, sectorY)` prevents parallel expeditions from creating the same sector
several times.

## Colonization

A Settler (Shipyard, Colony Logistics 1, Shipyard 4) flies to a free slot in a known sector and
reserves it at launch. The player chooses the cargo in the loading modal: at least the starting stock
of a new station (250 Carbon, 300 Titanium, 275 Hydrogenium), at most the cargo hold (2,000). It is
deducted from storage in the same transaction. The checks also cover ownership, the station limit
from research (colonizations in flight count) and that the account has no station in the target
sector yet.

On arrival the station is created on the slot; its starting stock is exactly the cargo. The Settler is
used up, the colony gets no ships and no starter pocket. If the origin station is destroyed during
the flight, the Settler flies on and founds the colony.

## Rare resources

Every point where four sectors meet carries a rare field (`CORNER_FIELD`: radius 1,100, 10–14
asteroids from the corner seed). Corner `(cx, cy)` is the upper left corner of sector `(cx, cy)`; its
kind follows a checkerboard:

```text
abs(cx + cy) even -> Kyber
abs(cx + cy) odd  -> Astatine
```

Every sector, also in the starting world, therefore touches exactly two Kyber and two Astatine
corners. The field is created from its own corner seed; each quarter lies in exactly one sector and
gets the same number of asteroids give or take one; each sector takes over only its quarter when it is
created. Station slots keep a distance of `RADIUS + SAFE_SPAWN_RADIUS` from the corners so that no
quarter is lost. The other rare resource does not occur in a corner field; the background consists
only of basic resources.

Outside the corners, rare resources occur as secondary or trace veins in field asteroids
(`FIELD_SECONDARY_RESOURCES`: Kyber weight 6, Astatine 2, next to 20 each for the basic resources);
the main vein of a field is always a basic resource.

If the own sector has less than 30,000 Kyber or 15,000 Astatine within 3,000 (`SLOT_RARE_MIN`,
`SLOT_RARE_RADIUS`, scanner level 5) of a slot, the generator finally scatters medium asteroids of
this kind there until the amount is reached, outside all starter pockets and corner fields. Because
the fields lie between the slots, the weakest slot would otherwise get hardly any rare resources.
This way every player finds enough of them after Spectral Analysis.

The resource definition marks Astatine and Kyber as `rare`. Massive asteroids must not contain `rare`
resources as a primary or secondary vein; as a trace vein they remain allowed.

Corner fields use their own size distribution (40% small, 50% medium, 10% large) without massive
asteroids.

## Depletion and balance

A depleted sector stays. Stations and trips are not deleted. Automatic asteroid replenishment,
private deposits and infinite reserves are not planned.

The current baseline protects the following orders of magnitude:

- Starter targets are about two to four minutes of flight away.
- A first full Mole round trip takes about 12 to 19 minutes.
- Three Moles need about 2 to 4.5 hours for a small starter asteroid.
- A fully occupied sector has about 80 days of reference reserves with three Moles per station.
- Target A: The fair share per slot (each asteroid divided by all slots within 6,000) carries every
  station to buildings and defenses 12 and research tiers 1–3, about 1.33 million, of which 41,000
  Kyber. Measure with `npm run world:report -- --supply`.

Replenishment is planned only when real game states show that exploration and colonization do not keep
old locations sufficiently viable. The smallest possible fallback would be rare new small basic
asteroids, again with finite reserves.

## Required checks

- The same seed and the same coordinates create the same sector.
- There is only one active generator path and one sector type.
- A fresh world contains exactly the configured connected set of sectors.
- Every sector has 6–8 slots with room for a starter pocket, at least 2,200 apart.
- Every slot has at least 30,000 Kyber and 15,000 Astatine within 3,000.
- The starting world of the dev seed reaches target A in the median; rare resources make up more than
  6% of the reserves.
- Every 2×2 sector block has exactly one star; it covers no slot.
- Ruin and gate never lie in the same sector and never in the starting world; there is no rock and no
  slot within the clearing radius of a ruin.
- A slot is never occupied or reserved twice, also with simultaneous foundings.
- Drones create only adjacent unknown sectors, each exactly once, and do not return.
- The existence of a sector does not make contained world objects visible without scanner coverage.
- A colony gets exactly its cargo and no free equipment.
- Players and bots use the same costs and times for shared actions.
- Depleted asteroids and sectors do not regenerate automatically.
- Every sector touches two Kyber and two Astatine corners.
