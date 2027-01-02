# Spec: bombers, destruction and the multi-station path

Status: implemented, values in playtest. After the playtest this spec becomes a short system
contract; the spec itself is deleted.

Basis: [design compass](./design-compass.md), section “Decisions”.

## Goal

Stations can be destroyed. This makes PvP the core, and a second station becomes a survival strategy.
The player flow:

1. An attacker beats the defense with fighters and gets bombers through.
2. Surviving bombers shoot levels off the building or the station defense they aim at. Lost building
   levels lower the integrity.
3. The defender sees the attack coming and can react: build a fleet, upgrade defenses, empty the
   storage or strike back.
4. Below 50% integrity, or if no building ever was above level 1, a strong enough hit on the Core
   destroys the station. A debris field remains.
5. Whoever loses their last station starts over with a starter station.

## Not part of this spec

- taking over stations (remains ruled out);
- alliances, joint attacks by several players, support fleets at allies;
- a repair lock, an emergency timer or a daily limit on attacks;
- logistics between own stations.

## 1. Bombers

New ship role `bomber`. One ship to start with:

| Value      | Starting value                                       |
| ---------- | ---------------------------------------------------- |
| Key, name  | `hammer`, Hammer                                     |
| Role       | `bomber`                                             |
| Attack     | 10                                                   |
| Defense    | 60                                                   |
| Cargo      | 0                                                    |
| Speed      | 75                                                   |
| Crew       | 12                                                   |
| Build time | 600                                                  |
| Cost       | 800 Carbon, 900 Titanium, 500 Hydrogenium, 150 Kyber |
| Unlock     | Shipyard 7, Weapons 2, Armor 3                       |

- Bombers hardly fight. They only act on the target chosen at the launch.
- Their speed determines the arrival time of a mixed fleet. For the defender this is a readable
  signal.
- Bombers may not fly to asteroids and do not salvage.
- The values are starting values for the playtest, not fixed.

## 2. Mixed attack fleets

Today an attack sends exactly one ship type (`spacecraftKey`, `amount`). Bombers need an escort, so
the attack is changed to a composition:

```text
POST attack  { stationId, targetStationId, fleet: { merlin: 40, hammer: 4 } }
```

- The roles `fighter` and `bomber` are allowed. All groups are locked in one transaction; the fleet
  travels together at the speed of the slowest ship.
- Storage: `combat_missions` gets a column `attacker_fleet jsonb` (`{ key: amount }`) instead of
  `attacker_station_spacecraft_id` and `attacker_amount`. The outbound and return trip remains a
  single `spacecraft_trip`. Its `station_spacecraft_id` points to the slowest group, `group_size` is
  the total number.
- Attack power = sum(number × effective attack) of all groups. Defense power = station defense +
  docked ships × defense, each with research. The defense of a ship counts only at home.
- The stronger side wins, the defender on a tie. The loser loses all ships involved (for the defender
  the docked ones). The winner loses the share `(loser power / winner power)^1.5` of each group,
  rounded down: about 35% at double superiority, about 12% at fourfold. The station defense
  takes no harm in the battle itself; only bombers aimed at it lower it (section 3).
- Loot: 30% of each unprotected resource. If the cargo hold of the survivors is too small, it is
  split in proportion to those amounts. Debris stays as before.
- Bots use the same route and the same service.

## 3. Integrity

Bombers work only if the attacker wins the combat and at least one of them comes through.

- **Target:** an attack with bombers names one of the seven buildings or the station defense, which is also
  the default. Every bomber that comes through deals 10 damage to it, +10% per level of Siege Doctrine and
  −20% with the defender's Damage Control.
- **Point Defense:** with this research and at least one defense upgrade above 0, the station shoots down a
  quarter of the bombers that survived the won battle, rounded up, before they hit. They count as losses;
  the report names them for both sides.
- **Levels:** each level withstands `round(12 × 1.2^(level − 1))`. Damage takes levels off the top, a
  building stops at level 1 and the rest of the damage is lost. Of the station defense the highest upgrade
  falls first, on a tie in the order Armor Plating, Guardian Cannon, Defense Drones, Minefield, down to 0.

  | Level | Withstands | Hammers for this level | Damage down to nothing | Hammers for all of it |
  | ----- | ---------- | ---------------------- | ---------------------- | --------------------- |
  | 1     | 12         | 2                      | 12                     | 2                     |
  | 5     | 25         | 3                      | 89                     | 9                     |
  | 10    | 62         | 7                      | 312                    | 32                    |
  | 15    | 154        | 16                     | 864                    | 87                    |
  | 20    | 383        | 39                     | 2239                   | 224                   |

- **Leftover damage** stays on the target and heals by 10% of the toughness per hour, on read.
- **Integrity** is derived, never stored: building levels above 1 that still stand ÷ levels above 1 at the
  highest level each building ever had (`station_buildings.peak_level`), in percent, rounded down. Every
  level of every building counts the same, the station defense does not count. A station that never had a
  level above 1 has 100%. Time does not change it; lost levels lower it and repairs raise it.
- **Core:** if the integrity before the hit is 50% or more, the Core is protected and stops at level 1. Below
  that, damage that also covers the toughness of level 1 destroys the station, from any level in one hit.
  A station that never had a building above level 1 is unprotected too, although it shows 100%: 2 Hammers
  destroy it. From the first level 2 on, the 50% rule applies.
- Everything that depends on the level follows in the same transaction: a running upgrade of the hit row and
  its waiting levels stop with a refund, Warehouse stock above the new capacity goes into the debris field
  of the battle, research that lost its Laboratory level pauses. What a smaller Dock or Hangar means for its
  ships is in [station capacities](./station-capacities.md).
- **Repair:** levels up to the peak cost half the resources, take the full build time with the usual bonuses
  and need no requirements. Cancelling refunds what was paid.
- **Who sees what:** the defender learns the target on impact and gets the exact levels, the integrity and
  the leftover damage. The attacker learns how many levels fell and, if a bomber came through, the
  integrity in steps (100–76, 75–51, 50–26, 25–1) and whether the Core is protected. The map shows others
  the same two values inside the scanner coverage only. The forecast shows ranges from the scanned tiers.
- The rules have no random part because they must be deterministic and explainable (AGENTS.md).

## 4. Destruction

If a hit takes the last level of the Core, the station is destroyed in the same transaction as the combat.
Nothing else destroys a station:

1. **Debris field** near the station, like after any battle: 300 from it or, if asteroids or older
   debris are in the way, 450 or 600:
   - the entire stock remaining after the loot;
   - 20% of the resources invested in buildings and defenses (`investedUpgradeCosts`, the same cost
     calculation as `calculateInfluence`);
   - docked ships by the existing 30% rule (`createDebrisFromLosses`).
2. **Ships:** All docked ships are lost. Trips that start from this station or return to it are
   aborted. Their ships fly with their cargo from the current position to the nearest own station
   (trip purpose `relocate`) and count there as under way until arrival. Running combat and salvage
   missions end without a result; world missions change their home station. Without another own
   station the ships are lost.
3. **Running work:** Construction and ship orders, mining assignments and world missions of the
   station are ended without a refund. Research belongs to the account and is kept.
4. **Records:** Buildings, resources, build orders and assignments are deleted, fleet rows set to 0
   (trips still refer to them). The row in `stations` is kept with `destroyed_at timestamptz` so that
   combat reports, debris fields and logbook keep their reference.
5. **Spawn slot:** An occupied slot becomes free again.
6. All station queries filter `destroyed_at is null`: map, scanner coverage, ranking, own stations,
   attack targets, bot snapshot, ticks.
7. Both players get a logbook entry.

The destruction runs exactly once: the combat transaction locks the target station with `for update`.
**Recall:** The attacker can turn a fleet back until it arrives (`POST /me/combats/:id/recall`). It
flies home from where it is and takes as long as it was out. There is no battle and no loot, warp fuel
is not refunded, and beginner protection ended by the launch stays ended. The defender and the
alliance see the warning disappear, but still learn nothing about the fleet.

A second simultaneous wave finds `destroyed_at` set and ends without combat; its fleet turns back.

## 5. Making incoming attacks visible

The advantage of active players comes only from reacting. For that the defender must see the attack
early:

- At the launch of an attack the defender immediately gets an **incoming attack**, regardless of their
  scanner: attacking station, target and arrival time. The composition stays hidden.
- As soon as the fleet enters their scanner coverage, they additionally see it as a radar contact as
  before.
- The station shows a list of incoming attacks with a countdown. The map marks the target station.
- Realtime event to the defender at the launch so that no reload is needed.

This does not contradict the scanner contract: the attack concerns an own station. It reveals only the
publicly known position of the attacking station.

## 6. Multi-station path

A second station is the insurance against destruction. The numeric target from the compass: the second
station after 1–2 days for a casual player.

- **The colonization costs are part of the Settler's price:** 8,000 Carbon, 8,000 Titanium, 3,000
  Hydrogenium, which fits into storage from Warehouse level 3 (10,500). They do not rise with the
  number of stations; the limit is the station limit from research
  ([sectors and colony](./sector-expansion.md#6-colony-ship)).

- The values are starting values; the playtest measures the actual time to the second station.

## 7. Restart after the last station

- A player without a station sees a restart dialog instead of the map.
- A restart founds a starter station as at registration (`seedAdminUser` or the registration path:
  spawn slot in a settlement sector, one Mole, starting buildings).
- The attack protection of 24 hours then applies again. For this, the protection check moves from
  `users.created_at` to a new column `users.protected_until`.
- Ranking and influence follow automatically from the remaining values.

## Implementation

Order, each with `npm run verify`:

1. **Mixed fleets** (section 2) without bombers: schema, service, route, frontend form, bots.
2. **Bombers and integrity** (sections 1, 3): configuration, columns, damage, report, display.
3. **Incoming attacks** (section 5).
4. **Destruction and restart** (sections 4, 7).
5. **Multi-station path** (section 6) and playtest measurement.

Affected places (selection): `combat/combat.ts`, `combat/salvage.ts`, `missions/world-mission.ts`,
`world/world.ts` (projection, `MILITARY_TRIP_PURPOSES`), `map/scanner-visibility.ts`,
`ranking/ranking.ts`, `bot/goal-*`, `game-config` (`spacecrafts.ts`, `buildings.ts`, `resources.ts`),
`shared` (role, reports, payloads), `DefenseTab.vue`, `TargetStationPanel.vue`, `StationPanel.vue`,
one migration with schema export.

## Acceptance criteria and tests

One focused test each:

- Mixed fleet: proportional losses, the slowest speed determines the arrival, atomic locks.
- Bombers without a victory or without survivors deal no damage.
- Toughness, leftover, healing, Siege Doctrine, Damage Control and Point Defense follow the formulas.
- A hit on a building: levels, leftover, stopped upgrade with refund, overflow in exactly one debris field,
  two waves at once.
- Integrity from levels and peaks, unchanged by time and by hits on the defense. Exactly 50% protects the
  Core, just below it a strong enough hit destroys.
- Two simultaneous waves on an unprotected Core: exactly one destruction, exactly one debris field.
- After the destruction: the station is neither on the map nor a target nor in the ranking; trips and
  assignments ended; combat reports still readable.
- An incoming attack is visible to the defender without scanner coverage, without composition.
- Restart: new station, new protection, no restart as long as a station exists.
- A bot carries out a mixed attack through the same service.

## Decisions

1. **Ships under way at a destruction** fly to the nearest own station (section 4).
2. **Integrity for others** is visible only inside the scanner coverage, in four steps; the API
   returns the upper limit of the step (25, 50, 75, 100) and whether the Core is protected, because the
   step 50 covers both sides of the limit.
3. **Integrity never regenerates.** Only repairs raise it.
4. **The main station** gets no special protection.

## Open after the first cut

- Bots do not build bombers yet. Which bots would send them is in the [bot contract](./bot-system.md).
