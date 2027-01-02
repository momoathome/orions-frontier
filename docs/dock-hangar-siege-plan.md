# Concept: Dock, Hangar and bombers against buildings

Status: slice 1 (Dock, Hangar, cargo, changeover, bots) and slice 2 (bombers against buildings, station defense, integrity by
buildings, repair) are built, slice 3 is not. Direction decided on 2027-01-02. All numbers are starting values, calculated from
`packages/game-config` and not yet checked by a playtest.

All stations in the examples are invented. The **example station** has a Hangar 10 today with 360 crew places of miners
and freighters and 80 Merlins, an income of 27,000 per hour, a full storage and a station defense of 200.

## Problem

Player feedback: too many resources, and fighters do not pay off. Both hold up against the rules:

- Miners and warships share one crew pool. 80 crew places bring about 6,000 per hour as miners, without risk. As Merlins
  they bring about 5,500 per raid of 50 minutes, if nobody defends.
- Cargo limits the loot, not the target. 80 Merlins carry 6,000; the example station would allow about 90,000.
- A larger shared Hangar would mostly add miners.
- Raids hardly hurt, so nobody needs a defense.

## Target picture

- Economy and military no longer compete for places, but for build slots, build time, Kyber and Astatine.
- The central question of a fleet owner: **attack, or keep the ships home as defense?** Ships away do not defend.
- An attacker chooses: plunder, weaken the economy, weaken the military or destroy the station.
- Bots are the everyday targets. There are no pirate stations.

## 1. Dock and Hangar

| Building   | Key      | Crew for                                                                                   | Capacity                              |
| ---------- | -------- | ------------------------------------------------------------------------------------------ | ------------------------------------- |
| **Dock**   | `dock`   | Mole, Titan (2, 6), Collector, Reclaimer (2, 8), Courier, Hauler (2, 6), Settler (10)      | today's formula with 1.1 for the 1.25 |
| **Hangar** | `hangar` | Merlin 1, Comet 2, Javelin 3, Sentinel 4, Ares 10, Nova 14, Horus 30, Reaper 60, Hammer 12 | today's formula without the 1.25      |

The ship role decides the pool: `fighter` and `bomber` belong to the Hangar, `miner`, `salvager`, `transport` and
`colony` to the Dock. One function in `game-config` holds this rule; nothing else may repeat it. The crew per ship does not
change. Voyager drones need no crew.

- **Why 1.1 (decided on 2027-01-02):** the 1.25 was added to leave room for a strike force next to the miners. That reason
  is gone. With 1.25 the example station could add 26% miners on the day of the change, with 1.1 only 11%.
- **Why the Hangar gets 1.0 (decided on 2027-01-02):** two full buildings would otherwise hold 88% more crew than one
  Hangar today. Warship places also become far cheaper: today about 800 places cost 204,000 resources beyond Hangar 10,
  with Astatine; now a second building brings them for about 77,000. Raising the capacity later is easy, lowering it would
  overfill stations.
- Every new station starts with both at level 1. Beginners need no extra rule, and the mission "first defense" stays.
  Prefab Colonies raises both to 5.
- Fleet Coordination raises both.

### Costs, time and crew per level

Dock and Hangar cost the same, exactly what the Hangar costs today. Nobody paid too much or too little for an existing
level, and the next level still always fits into storage. Times are before Core and research bonuses.

| Level | Carbon  | Titanium | Hydrogenium | Kyber  | Astatine | Time    | Crew Dock | Crew Hangar | Both, today  |
| ----- | ------- | -------- | ----------- | ------ | -------- | ------- | --------- | ----------- | ------------ |
| 1     | –       | –        | –           | –      | –        | –       | 22        | 20          | 42, 25       |
| 2     | 340     | 460      | –           | –      | –        | 0.3 h   | 37        | 34          | 71, 42       |
| 3     | 510     | 700      | –           | –      | –        | 0.4 h   | 58        | 52          | 110, 66      |
| 4     | 780     | 1,060    | 210         | –      | –        | 0.6 h   | 84        | 76          | 160, 95      |
| 5     | 1,190   | 1,620    | 320         | –      | –        | 0.9 h   | 117       | 106         | 223, 133     |
| 6     | 1,810   | 2,470    | 490         | 330    | –        | 1.3 h   | 156       | 142         | 298, 178     |
| 7     | 2,770   | 3,770    | 750         | 460    | –        | 1.9 h   | 204       | 185         | 389, 232     |
| 8     | 4,220   | 5,750    | 1,150       | 650    | –        | 2.7 h   | 259       | 236         | 495, 295     |
| 9     | 6,440   | 8,780    | 1,760       | 910    | –        | 3.9 h   | 324       | 295         | 619, 369     |
| 10    | 9,810   | 13,380   | 2,680       | 1,270  | –        | 5.7 h   | 399       | 362         | 761, 453     |
| 11    | 14,970  | 20,410   | 4,080       | 1,770  | 1,020    | 8.2 h   | 484       | 440         | 924, 550     |
| 12    | 22,820  | 31,120   | 6,220       | 2,480  | 1,430    | 11.9 h  | 579       | 527         | 1,106, 658   |
| 15    | 80,950  | 110,380  | 22,080      | 6,820  | 3,920    | 36.3 h  | 939       | 854         | 1,793, 1,068 |
| 20    | 667,650 | 910,430  | 182,090     | 36,660 | 21,080   | 232.8 h | 1,821     | 1,655       | 3,476, 2,069 |

"Both, today" is the crew of a station with both buildings at that level, and what the single Hangar gives today.

### Changeover of the live world

Each station gets the levels its fleet needs. Crew counts all ships of the pool: docked, away, stationed elsewhere and in
the build queue.

- **Dock** = the higher of today's Hangar level and the lowest level that holds the civilian crew.
- **Hangar** = the lowest level that holds the warship crew, at least 1.

| Station         | Today     | Dock                  | New Hangar          |
| --------------- | --------- | --------------------- | ------------------- |
| Example station | Hangar 10 | 10: 360 of 399 places | 5: 80 of 106 places |
| Smaller example | Hangar 7  | 7: 180 of 204 places  | 2: 30 of 34 places  |
| New station     | Hangar 1  | 1: all ships fit      | 1: 0 of 20          |

- **No station starts over its limit.** Without the first rule it could: whoever fills today's 453 places with miners
  alone would exceed the 399 of Dock 10 and gets Dock 11.
- **Technically** the row `hangar` is renamed to `dock`, so a running upgrade keeps its end and paid cost. Waiting jobs
  for the Hangar become Dock jobs. A new row `hangar` is added. If a Dock had to be raised, its waiting jobs no longer
  follow and the existing rule drops them with a refund.
- The migration counts Fleet Coordination in, and runs in one transaction at the start of the API, before the first tick.
- **Side effect:** the free Hangar levels count as invested. Hangar 5 is worth about 70 influence.
- **Before the release:** a trial run on a fresh anonymized copy with a list of every station before and after.
- **Way back:** old code does not know `dock`. Returning means restoring the dump taken before, as described in
  `deploy/README.md`.
- **Players are told** through an announcement: why, what moved where, and that nothing was lost. It goes out with the release, not before: otherwise filling up with cheap Merlins would earn free Hangar levels.

For the example station, Hangar 5 to 10 costs about 70,000 resources and 15 hours of build time before bonuses, without Astatine. That
gives the surplus a goal at once.

### Shipyard

- A ship order checks the pool of each ship. An order with Moles and Merlins needs room in both, otherwise nothing is
  built, as today.
- The pools are checked apart: a full Dock never blocks a Merlin, a full Hangar never blocks a Mole.
- **Production slots, queue and build times stay shared.** Miners and warships therefore still compete for the Shipyard.
- The error says which building is full and names both numbers.
- Gifts from the admin, rewards of missions and contracts use the same check.
- The build form shows the crew bar of the matching building, the Fleet tab shows both.

## 2. Cargo

| Ship     | Cargo today | New   | Per crew place, today → new |
| -------- | ----------- | ----- | --------------------------- |
| Merlin   | 50          | 100   | 50 → 100                    |
| Comet    | 100         | 220   | 50 → 110                    |
| Javelin  | 100         | 250   | 33 → 83                     |
| Sentinel | 35          | 80    | 9 → 20                      |
| Ares     | 200         | 600   | 20 → 60                     |
| Nova     | 250         | 600   | 18 → 43                     |
| Horus    | 1,000       | 2,000 | 33 → 67                     |
| Reaper   | 2,000       | 4,000 | 33 → 67                     |
| Hammer   | 0           | 0     | 0                           |

Small ships plunder best, capital ships fight best. The Comet, today worse than the Merlin in attack per crew and equal
in cargo, becomes the raider. The Sentinel stays a guard.

Merlin raids against the example station (weapons, cargo and ion research at 5):

| Attack | At home | Lost | Loot   | Result after losses | Victim's income lost |
| ------ | ------- | ---- | ------ | ------------------- | -------------------- |
| 80     | none    | 2    | 11,700 | +11,300             | 0.4 h                |
| 80     | 80      | 41   | 5,850  | −2,350              | 0.2 h                |
| 181    | none    | 1    | 27,000 | +26,800             | 1.0 h                |
| 181    | 181     | 80   | 15,150 | −850                | 0.6 h                |
| 362    | none    | 1    | 54,150 | +53,950             | 2.0 h                |
| 362    | 362     | 150  | 31,800 | +1,800              | 1.2 h                |

**Why double and not triple:** with triple cargo the largest raid would take 81,200, about three hours of income. Equal
fleets roughly break even with double, so scouting and timing decide. No separate cap on loot: if raids hurt too much in
the playtest, `COMBAT.LOOT_SHARE` (30%) is the lever.

## 3. Bombers against buildings

### Choosing the target

- A fleet with bombers picks **one** target at launch: one of the seven buildings or the **station defense** as a whole.
  Single defense upgrades are not selectable, and neither is the integrity. Without a choice it is the station defense,
  for players, scripts and bots alike.
- It needs a won battle and surviving bombers. Every such wave does both: it takes levels off the target and lowers the
  integrity, see "Integrity depends on the buildings".
- The attack dialog shows the choice only while the fleet has a bomber, and only then sends a target. The choice comes
  back with the bombers; a new dialog starts with the station defense. The API refuses a target without bombers.
- The defender sees the attack as today and learns the target only on impact.

### Damage

- Each surviving Hammer deals **10 damage**, +10% per level of Siege Doctrine, −40% with Damage Control.
- A level withstands `round(20 × 1.12^(level − 1))`. Damage removes levels from the top until it runs out or level 1 is
  reached. Only the level counts, not the kind of building.
- **Leftover damage stays** and heals by a tenth of the current level's toughness per hour, computed on read like the
  integrity. Quick waves add up, pinpricks over days do not.

| Level | Toughness | One level | Three levels | Down to 1 | One level, with Damage Control | One level, with Siege 5 |
| ----- | --------- | --------- | ------------ | --------- | ------------------------------ | ----------------------- |
| 5     | 31        | 4 Hammer  | 9            | 11        | 6                              | 3                       |
| 10    | 55        | 6         | 15           | 33        | 10                             | 4                       |
| 15    | 98        | 10        | 27           | 73        | 17                             | 7                       |
| 20    | 172       | 18        | 47           | 142       | 29                             | 12                      |

Attacks with all 362 crew places of a Hangar 10 on a Dock 10:

| Fleet                 | At home     | Hammers left | Dock   | Attacker's losses |
| --------------------- | ----------- | ------------ | ------ | ----------------- |
| 15 Hammer, 182 Merlin | none        | 15           | 10 → 7 | 200               |
| 15 Hammer, 182 Merlin | 80 Merlins  | 13           | 10 → 8 | 9,700             |
| 15 Hammer, 182 Merlin | 181 Merlins | 9            | 10 → 9 | 28,900            |
| 28 Hammer, 26 Merlin  | none        | 26           | 10 → 4 | 5,100             |

The last row is the harshest case: it needs 66,000 resources in Hammers and an undefended station. Station defenses
alone (200 here) do not stop it. This is the value to watch in the playtest.

### Integrity depends on the buildings

Decided on 2027-01-02. Today a station with level 20 buildings falls in the same three waves, to the same four Hammers, as
one with level 5 buildings. Damaging buildings would then be pointless. Integrity stays a value from 0 to 100 (125 with
Structural Reinforcement) with +1 per hour, but the damage follows from the buildings:

- **Hull** = the sum of the toughness of all seven buildings at their current level, without leftover damage.
- **Brace** = the most one wave can take: `40 − average building level`, at least 20 and at most 35.
- **Every won wave with surviving bombers** costs `min(brace, bombers × 10 / hull × 100)`, rounded, at least 1, whatever
  its target is and also when the target has no level left to lose. Siege Doctrine and Damage Control multiply the
  result, also above the brace, as today. Hull and brace count as they were before the hit. At 0 the station is destroyed.

| All buildings at | Hull  | Brace | Hammers for a full wave | Waves, full | Waves with 4 Hammer | 10 Hammer | 20 Hammer |
| ---------------- | ----- | ----- | ----------------------- | ----------- | ------------------- | --------- | --------- |
| 1                | 140   | 35    | 5                       | 3           | 4                   | 3         | 3         |
| 5                | 217   | 35    | 8                       | 3           | 6                   | 3         | 3         |
| 10               | 385   | 30    | 12                      | 4           | 10                  | 4         | 4         |
| 15               | 686   | 25    | 17                      | 4           | 17                  | 7         | 4         |
| 20               | 1,204 | 20    | 24                      | 5           | 34                  | 13        | 6         |

- **Full waves times Hammers:** level 5 needs 24 Hammers that get through, level 20 needs 125. Today it is 12 for both.
- With Siege Doctrine 5 the full waves drop to 2 (up to level 5), 3 (level 10 and 15) and 4 (level 20). Damage Control
  raises them to 5, 6, 7 and 9. The waves ignore the integrity that returns between them.
- **Hitting only buildings** hardly speeds it up. Each lost level weakens the hull and, above level 5, raises the brace a
  little. At level 20 five full waves on the Dock go 20, 20, 20, 21, 21, while the hull falls from 1,204 to 1,102 and the
  Dock to level 8. Only a small fleet against a high station saves waves:

| Always the highest building, all start at | 4 Hammer   | 10 Hammer  | 20 Hammer | Full waves |
| ----------------------------------------- | ---------- | ---------- | --------- | ---------- |
| 5                                         | 6          | 3          | 3         | 3          |
| 10                                        | 10         | 4          | 4         | 4          |
| 20                                        | 30 (of 34) | 12 (of 13) | 6         | 5          |

- So the target decides **what the victim loses on the way**, and the building levels decide **how fast** the station falls.

### Station defense as a target

All four upgrades together are one target with one leftover damage.

- A level withstands the same as a building level. Each time the **highest** upgrade loses a level; on a tie the order is
  Armor Plating, Guardian Cannon, Defense Drones, Minefield. Without levels left the defense is at 0, which is its
  starting level.
- The leftover heals by a tenth of the highest upgrade's current toughness per hour. With every upgrade at 0 there is no
  leftover, the hit then only costs integrity. A station without any defense level can still be chosen: the attacker may not
  know.
- The battle is fought with the defense as it was. The hit helps the **next** wave.
- Each upgrade remembers its own highest level and is repaired on its own for half the price.

| Levels (Armor, Cannon, Drones, Mines) | Score | 5 Hammer | 15 Hammer | 30 Hammer | Repair after 15 Hammer |
| ------------------------------------- | ----- | -------- | --------- | --------- | ---------------------- |
| 4, 2, 3, 2                            | 103   | 90       | 41        | 0         | 1,025                  |
| 6, 4, 6, 4                            | 264   | 241      | 191       | 94        | 1,705                  |
| 9, 7, 9, 6                            | 665   | 616      | 537       | 420       | 3,295                  |
| 12, 10, 12, 10                        | 1,670 | 1,670    | 1,472     | 1,321     | 6,210                  |
| 15, 12, 15, 12                        | 3,327 | 3,327    | 3,090     | 2,713     | 6,255                  |

The repair is cheap next to a Dock level, because the upgrades are. The value of this target is the easier next wave.

### Effect per building

| Target     | Effect                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------- |
| Dock       | fewer places; 10 → 9 grounds 36 of 360 crew, 10 → 8 already 101                               |
| Hangar     | fewer places; 10 → 9 leaves 295 of 362                                                        |
| Warehouse  | less storage and less of it protected; what no longer fits goes into the debris of the battle |
| Shipyard   | slower building, ship classes above the level are locked                                      |
| Core       | slower upgrades, missing requirement for some research                                        |
| Scanner    | smaller radius, also for the alliance radar                                                   |
| Laboratory | slower research, the next tier may be locked                                                  |
| Defense    | lower defense score in the next battle                                                        |

Research keeps using the highest level across all own stations. A hit on a laboratory therefore locks a tier only if no
other station has the level: a second station is insurance. Research already running finishes. Waiting research whose
requirement fell away **pauses** instead of being dropped with a refund as today.

### Grounded ships

One rule for both buildings: **a flight may only start if the crew away plus the starting crew fits into the capacity.**

- Ships under way finish their trip and deliver. Only the next start is checked, so nothing is lost.
- A mining group that no longer fits sends the part that fits. The rest waits docked, keeps its job and starts again on
  its own when there is room.
- Grounded warships still defend. Supporting fleets stationed elsewhere count as away.
- New ships cannot be built until there is room, as today.

### Repair

- The station remembers the highest level each building and each defense upgrade ever had. Every level up to it costs **half the resources and half
  the time**, before the usual bonuses.
- The button says "Repair to level 9", with the old price struck through; the card shows "Damaged, was level 10".
- A running upgrade of a building or defense upgrade that lost a level stops with a refund, and waiting levels of it are
  dropped with a refund. Otherwise a player would have paid for level 11 and received level 8.
- Example: Hangar 10 costs 27,140 and 5.7 hours before bonuses, as a repair half of both.

### Order on impact

Battle → loot → damage → Warehouse overflow into the debris → debris field. All in the existing combat transaction,
under the station lock.

### Reports

- The attacker learns the target, the levels lost and the integrity in steps as today, if ships survive. The leftover damage stays hidden.
- The defender sees everything, with a button to the repair.
- The attack dialog shows the three rough building tiers the map already shows inside scanner range (1–4, 5–9, from 10) and gives the number
  of bombers as a range. Outside scanner range it shows no tiers. Exact levels are not revealed.

## 4. Bots

Slice 1 adapts the bots that are on `main`, with the smallest change that makes them use both buildings correctly.
`feat/smarter-bots` follows later and is then adapted to the two pools. The table describes that end state; its bots plan
with one crew pool split by `minerCrewShare`, and that split disappears. Slice 1 takes from it what has a counterpart on
`main`.

| Decision                   | Today in the branch                                   | New                                                                       |
| -------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| How many miners?           | up to 55–80% of the Hangar crew                       | up to 85% of the Dock, the rest for freighters, salvagers and the Settler |
| When more places?          | payback of miners plus their share of the next Hangar | same calculation with the next **Dock** level                             |
| How many warships?         | crew the miners leave free, capped by wealth          | the whole Hangar, still capped by wealth (`fleetShare`)                   |
| When a higher Hangar?      | when no fighter fits any more                         | when the Hangar is full and wealth allows more, up to the profile's ratio |
| Research for Astatine      | when Warehouse or Hangar needs it                     | when Warehouse, Dock or Hangar needs it                                   |
| Estimating a foreign fleet | 25% of the crew the visible Hangar tier suggests      | a higher share, about 60%, because miners no longer live there            |

- **Hangar level in relation to the Dock:** industrialist 0.5, pioneer and technocrat 0.6, warlord 1.0. This keeps the
  profiles apart.
- **Expected reaction:** bots build more warships, because miners no longer take the room. Defended stations become more
  common, raids on them more expensive. The cap by wealth has to hold this back; the playtest compares fleets before and
  after.
- Without the change bots would keep working but wrongly: they would look for miner places in the Hangar and build it for
  that. The bot change therefore ships together with slice 1, never later.
- The playtest tools (`softlock-analyzer`, `decision-quality`) watch both buildings.

### As targets and attackers

- Bots must earn enough to be worth a raid; `feat/smarter-bots` works on that.
- Only warlike profiles choose building targets, and only after they were attacked themselves. This keeps beginners from
  losing levels to a bot that never sleeps.
- There should be several bots in reach of every player. How many, and how close, is a separate decision after the playtest.

## API changes

| Place                                     | Slice | Change                                                                                              |
| ----------------------------------------- | ----- | --------------------------------------------------------------------------------------------------- |
| `GET /stations/:id/spacecrafts`           | 1     | new `dock: { capacity, used }`; `hangar` keeps its shape but **means warships only**                |
| Ship definition                           | 1     | new `crewBuilding: 'dock' \| 'hangar'`, so clients need no rule of their own                        |
| Building key and effect type              | 1     | new `dock` and `dock_capacity`                                                                      |
| `POST` for building ships                 | 1     | same request; rejection with `reason: 'dock_full'` or `'hangar_full'`                               |
| Mission and contract rewards, admin gifts | 1     | the same two reasons                                                                                |
| Public game data and guide                | 1     | both buildings, new cargo values                                                                    |
| `POST` attack and forecast                | 2     | optional `bombTarget`: `station_defense` (default) or a building key; without bombers it is refused |
| Combat report and logbook                 | 2     | `bombTarget` and `levelsLost`; the leftover damage only for the defender                            |
| Building response                         | 2     | `peakLevel`, `damage` and `repair`; costs and time already halved                                   |
| Starts of mining, transport, Settler      | 2     | rejection `reason: 'grounded'`                                                                      |

The changed meaning of `hangar` can surprise own scripts of players with an API token. It belongs into the announcement.

## Technical outline

| Area            | Change                                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config          | `dock` in `buildingKeys`, pool per role, capacity formula, costs, cargo values, siege values                                                                   |
| Database        | `station_buildings`: `peak_level`, `damage`, `damaged_at`; `stations`: `defense_damage`, `defense_damaged_at`; `combat_missions`: `bomb_target`, `levels_lost` |
| Station         | `spacecraft.ts`: crew per pool for orders, gifts and the response                                                                                              |
| Starts          | one shared check for mining, transport, Settler, attack and support                                                                                            |
| Combat          | building damage next to `damageStation`; overflow as `extra` of `createDebrisFromLosses`                                                                       |
| Contracts       | `freeCrew` per pool for offers and ship rewards; the Dock joins the building contracts                                                                         |
| Integrity       | hull and brace in `integrity.ts`; one function for battle, forecast, guide and bots                                                                            |
| Client          | Dock card, two crew bars, target choice in the attack dialog, repair state, station picture                                                                    |
| Image and texts | image for the Dock (done); texts of Hangar and Fleet Coordination, guide and data page in both languages                                                       |
| Docs            | `station-capacities.md`, `station-destruction.md`, `bot-system.md`                                                                                             |

## Slices

1. **Dock, Hangar and cargo** together, with changeover and bots. Playable alone.
2. **Bombers against buildings** with damage, grounded ships, overflow and repair.
3. **Bots use building targets**, and more bots if the playtest supports it.

Decided on 2027-01-02: slice 1 starts from `main`. Slice 2 builds on it, after the changeover was tried on an anonymized
copy of the live world. The contracts branch is left out for now and has to be adapted to the Hangar when it follows.

Decided later: Dock, Hangar, cargo, bomber targets and `feat/smarter-bots` are **released together as one feature**, not in
parts. `feat/smarter-bots` uses the Hangar and has to be adapted to both slices before that.

Each slice ends with `npm run verify`.

### Focused tests

- Changeover: levels, running upgrades and waiting jobs survive; a station full of miners gets a higher Dock; no station is
  over its limits; ships away and in the queue count.
- A full Dock does not block a Merlin, a full Hangar does not block a Mole; two orders at once never exceed a pool.
- Damage: several levels, leftover, healing, level 1 as the floor, both researches.
- Two waves at once: levels fall once per wave, overflow lands in exactly one debris field.
- Integrity: a level 5 and a level 20 station lose different shares to the same bombers; the same wave costs the same integrity on
  every target; at 0
  exactly one destruction, also after a hit on a building.
- Station defense: the highest upgrade falls first, the fixed order on a tie, 0 as the floor, one shared leftover.
- Grounded miners keep their job and start again after the repair.
- A repair costs half up to the old peak and the full price above it.

### What the playtest must show

| Question                        | Target                                                    |
| ------------------------------- | --------------------------------------------------------- |
| Do raids pay?                   | loot above own losses in most raids                       |
| Do raids hurt too much?         | median below one hour of the victim's income              |
| Does the economy jump?          | mining income at most 10% above the run before            |
| Is the military built?          | Hangar at least half as high as the Dock                  |
| Do building hits stay bearable? | repaired within a day, no station stuck at 1              |
| Is anyone hit in series?        | count levels lost per station and day                     |
| Do stations fall too easily?    | bombers and waves per destroyed station, by average level |

## Open decisions

1. **Protection against series at night:** none in this concept, only Damage Control, healing and cheaper repair.
   Recommended: decide after the playtest, with the card on night protection.
2. **Station picture:** does the Dock get its own module on the map? Recommended: yes, in slice 1.

Decided while building slice 2, each the smallest choice that fits; change them if the playtest says so:

3. **What the attacker learns:** the exact integrity damage of a wave, as before, and the total of levels lost, never
   which ones, nor leftover damage or levels before and after. The integrity damage hints at the average building level.
4. **Forecast:** only inside the scanner coverage and only as a range. Its low end assumes that the defender has Damage
   Control. Leftover damage from earlier hits is not included.
5. **A target without bombers** in the fleet is refused.
6. **Waiting miners** stand in the Dock: they are not locked, defend the station and are the first a recall takes. What
   flies again later can become an assignment of its own. A transport route waits as a whole.
7. **Refund of a stopped upgrade** comes first, the Warehouse overflow after it, so the refund never vanishes silently.
8. **Repairs need no requirements** and do not count for achievements. Lost levels leave no debris.
9. **Half-price levels** cannot be farmed: influence and destruction debris count the current level at the full price, and
   bombers are needed to lose a level at all.
10. **Research also pauses after a station fell**, if a job then lacks its building level. Jobs that the fallen station
    had paid for end with it.
11. **Healing** of leftover damage uses the toughness of the current level. Damage left at the floor is dropped.
12. **Bots** repair first: the Dock before Hangar and Warehouse, damaged defenses before new ones. They hit the
    default target, the station defense, until slice 3. So a bot that strikes back already takes defense levels from a
    player, which slice 3 wanted to keep to warlike profiles. Recommended: decide with slice 3.
13. **Attacks already under way at the release** have no target stored and hit the station defense. Reports finished before
    show only their integrity damage.
14. **Split fleets:** brace and the minimum of 1 count per wave. 48 Hammers in two waves take up to twice the brace, and
    single Hammers profit from rounding up: with Damage Control at level 20 one Hammer takes 1 instead of 0.5. Every wave
    still has to win its own battle. Recommended: watch it in the playtest; a limit per hour would be the lever.
