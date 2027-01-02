# Spec: bombers, destruction and the multi-station path

Status: implemented, values in playtest. After the playtest this spec becomes a short system
contract; the spec itself is deleted.

Basis: [design compass](./design-compass.md), section “Decisions”.

## Goal

Stations can be destroyed. This makes PvP the core, and a second station becomes a survival strategy.
The player flow:

1. An attacker beats the defense with fighters and gets bombers through.
2. Surviving bombers lower the integrity of the station and shoot levels off the building or the station
   defense they aim at. One wave is never enough to destroy.
3. The defender sees the attack coming and can react: build a fleet, upgrade defenses, empty the
   storage or strike back.
4. At integrity 0 the station is destroyed. A debris field remains.
5. Whoever loses their last station starts over with a starter station.

## Not part of this spec

- taking over stations (remains ruled out);
- alliances, joint attacks by several players, support fleets at allies;
- repair of integrity for resources, shields or other new defense systems;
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
| Speed      | 50 (slowest combat ship)                             |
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

- New columns in `stations`: `integrity integer not null default 100` and
  `integrity_updated_at timestamptz not null`.
- **Regeneration** is calculated on read, not per tick:
  `current = min(max, stored + floor((now − integrity_updated_at) / 1 h))`; `max` is 100, with
  Structural Reinforcement 125. Every change writes the current value and sets
  `integrity_updated_at = now`.
- **Damage** occurs only if the attacker wins the combat and at least one bomber survives:

  ```text
  hull        = Σ toughness(level) of all seven buildings      toughness(level) = 20 × 1.12^(level − 1)
  brace       = 40 − average building level, kept between 20 and 35
  wave damage = min(brace, 100 × surviving bombers × 10 ÷ hull)
  ```

  | All buildings at | Hull  | Brace | Hammers for a full wave | Full waves to 0 |
  | ---------------- | ----- | ----- | ----------------------- | --------------- |
  | 1                | 140   | 35    | 5                       | 3               |
  | 5                | 217   | 35    | 8                       | 3               |
  | 10               | 385   | 30    | 12                      | 4               |
  | 15               | 686   | 25    | 17                      | 4               |
  | 20               | 1,204 | 20    | 24                      | 5               |

  Siege Doctrine raises the result by 10% per level, also above the brace; Damage Control lowers it by
  40%. Two full waves are enough only against a young station with Siege Doctrine 5.

- **Target:** an attack with bombers names one of the seven buildings or the station defense, which is also
  the default. The wave damage above is the same for every target, also when it has no level left to lose.
  The chosen target gets `surviving bombers × 10` damage, changed by the same two technologies:
  - Each level withstands its toughness. Damage takes levels off the top, a building stops at level 1.
    Of the station defense the highest upgrade falls first, down to 0.
  - Leftover damage stays on the target and heals by 10% of the toughness per hour, on read.
  - Everything that depends on the level follows in the same transaction: a running upgrade of the hit
    row and its waiting levels stop with a refund, Warehouse stock above the new capacity goes into
    the debris field of the battle, research that lost its Laboratory level pauses. What a smaller
    Dock or Hangar means for its ships is in [station capacities](./station-capacities.md).
- **Repair:** `peak_level` keeps the highest level ever. Levels up to it cost half the resources and
  time and need no requirements. Cancelling refunds what was paid.
- **Who sees what:** the defender learns the target on impact and gets the exact levels and the leftover
  damage. The attacker learns only how many levels fell. The forecast shows ranges and only inside the
  scanner coverage.

- The compass suggested a random value of 20–35. This spec takes a fixed formula because rules must be
  deterministic and explainable (AGENTS.md). Whoever gets more bombers through deals more damage.
- Integrity is visible to the owner, to others only inside the scanner coverage and then roughly in
  steps (100–76, 75–51, 50–26, 25–1).
- The combat report names the wave damage and the new integrity: to the defender exactly, to the
  attacker only after damage and then in steps; without damage the attacker does not learn it.

## 4. Destruction

If integrity falls to 0, the station is destroyed in the same transaction as the combat:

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
- Wave damage follows the formula (stations at level 1 to 20; 4, 10 and 20 bombers).
- A hit on a building: levels, leftover, stopped upgrade with refund, overflow in exactly one debris field,
  two waves at once, destruction through a building hit.
- Regeneration: +1 per full hour, never above 100, without a tick.
- Two simultaneous waves on a station with integrity 30: exactly one destruction, exactly one debris
  field.
- After the destruction: the station is neither on the map nor a target nor in the ranking; trips and
  assignments ended; combat reports still readable.
- An incoming attack is visible to the defender without scanner coverage, without composition.
- Restart: new station, new protection, no restart as long as a station exists.
- A bot carries out a mixed attack through the same service.

## Decisions

1. **Ships under way at a destruction** fly to the nearest own station (section 4).
2. **Integrity for others** is visible only inside the scanner coverage, in four steps; the API
   returns the upper limit of the step (25, 50, 75, 100).
3. **Regeneration** stays at +1/h for now.
4. **The main station** gets no special protection.

## Open after the first cut

- Bots do not build bombers yet; they only take existing bombers along in raids, always
  against the station defense.
