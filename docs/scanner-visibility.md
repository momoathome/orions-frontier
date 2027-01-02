# Scanner, radar and spatial visibility

Visibility is determined purely by space. Each station creates a detection circle in world
coordinates with its own scanner level. The player sees the union of the circles of all own
stations. Sectors are not a visibility or permission boundary.

## Rules

For a point `p` and the own stations `s`:

```text
scanned(p) = own object
             or there is an own station s with
             (p.x - s.x)² + (p.y - s.y)² <= scannerRange(s)²
```

- The check runs on the server in world units. An object on the edge of the circle counts as scanned.
- Each station uses only its own scanner level. Overlapping circles do not reinforce each other.
- Own stations, ships and missions stay visible regardless of coverage.
- Permission checks use the same rule as map queries. A known UUID does not bypass the scanner.
  Outside the coverage, detail and action endpoints answer with `NOT_FOUND`.
- The check runs again immediately before an order is created. An older map response is not a
  permission.
- An order may use any target that any own station covers. Knowledge is shared within the own station
  network; distance and travel time remain the cost.
- **Alliance radar:** With an alliance and the research Linked Alliance Scanner, the “own stations”
  are the stations of all members; without the research only the player's own. What counts is the
  research of the viewer, not that of the members whose stations they see. Each station uses its
  scanner level and its owner's Sensor Arrays research. The rule applies equally to sight and orders.
  Two things stay personal: asteroids outside the coverage that own ships are working on, and the
  research lock of the veins. After leaving or being removed, only the own network applies again
  immediately.
- **Resource search** (`GET /world/resource-search`): lists asteroids, wrecks and debris with a
  resource only inside the coverage, with the same research lock for veins as the map, limited
  to 50. Players sort by distance, primary resource or remaining amount; the server sorts before the limit. With `resource=wreck` it lists all wrecks and debris with remaining cargo.
- The map draws the alliance coverage as one area with one outer contour; gaps in the network appear
  as their own contour. Test data: `apps/api/src/tools/dev-alliance.ts`.

The scanner range is defined only in `@orions-frontier/game-config` (`scanner_range`: level 0 = 0,
level 1 = 1,000, up to level 5 +500 each, then +200 each, level 15 = 5,000, times Sensor Arrays).
API, bots and UI use the same calculated value. `GET /stations` returns it as `scannerRange`; the
frontend does not calculate it itself.

## Visibility by object type

| Object                        | Outside the coverage                    | Inside the coverage                              |
| ----------------------------- | --------------------------------------- | ------------------------------------------------ |
| Asteroid                      | Position, size, kind (`scanned: false`) | Veins and remaining amounts                      |
| Foreign station               | Name, position, owner, neutral image    | rough `visualProfile` (tiers 0–3)                |
| Debris (`kind` debris)        | invisible                               | like an asteroid: size, veins, remaining amounts |
| Wreck (freighter, ruin, gate) | like an asteroid: position, size, kind  | like an asteroid: veins and remaining amounts    |
| Combat fleet, mission         | invisible                               | Radar contact: position, vector, rough signature |
| Foreign combat                | invisible                               | Location, winner, size classes, rough direction  |
| Foreign civilian traffic      | faint point without signature           | Radar contact                                    |
| Own station, trip             | complete                                | complete                                         |

- Miners may fly blind to unscanned asteroids. Composition and reserve become visible to the player
  as soon as an own assignment there sends its first load on the way back.
- Attacks may hit any station on the map, also outside the coverage. Inside the coverage the combat
  forecast uses the scanner. Outside, it only estimates the chance of winning from the player's own
  last combat report, that is, from what survivors saw at the target; without a report the fleet
  flies blind.
- Debris, foreign movements and salvage stay tied to the coverage. Debris fields are asteroids of
  kind `debris`; outside the coverage the server filters them from list and detail unless an own
  assignment has already revealed them.
- Wrecks show their shape everywhere so that ruins and gates stand out as targets; their contents and
  the assignment of Salvagers need the coverage.
- The integrity of foreign stations is visible only inside the coverage, and then roughly in four
  steps, with the note whether the Core is protected.
- Exception: An attack on an own station is visible immediately as an incoming attack with arrival
  time, on the map as a marker at the station, without composition and origin of the fleet. With
  Signature Analysis the defender sees both in advance, on the map as a flight path. After the
  combat, the combat report in the logbook shows the defender the attacker, the origin station and
  its coordinates.
- Alliance: All current members see incoming attacks on members and combat reports of members with
  exactly the fields of the affected member (that member's Signature Analysis, not their own), but
  only from their own joining onwards. Leaving or being removed withdraws them immediately.
- After a battle the report shows both sides the attack of each attacking ship type, and with the
  docked ships also their defense, research of the battle included.
- The attacker sees defense, docked ships and their losses only if at least one ship returns home;
  otherwise only the total number of defender losses.
- `visualProfile` contains no exact building levels, fleet numbers, cargo or order data.
- A radar contact contains no start and target coordinates, no cargo, no assignment ID, no mission
  owner and no exact group size. Inside the coverage, a fleet (attack, return flight, garrison
  flight) carries only its size class (`sizeClass`: under 10, 10–49, 50–149, 150+); the map shows it
  as a red wedge of light ships. Only an attack on an own station with Signature Analysis gets the
  `formation` (light and capital ships) and the `fleet` (number per ship type). The client
  interpolates briefly between the five-second updates.
- Inside the coverage, debris carries its time of creation (`createdAt`) so that the map can hold it
  back until the end of the combat scene.
- A combat (`GET /world/combats`) shows participants and their alliance exactly the combat report
  they may also read in the logbook. Everyone else needs the station inside their coverage and sees
  neither names nor ship types, numbers or origin, only the approach direction in 45° steps. Details
  in `docs/visible-combat.md`.
- If a player loses a station, their own orders continue; the coverage shrinks immediately.
- Kyber and Astatine veins are additionally tied to research (Spectral and Deep Spectral Analysis).
  Filtering is per vein in SQL; an asteroid without a visible vein is missing entirely. Wrecks and
  debris are exempt: they show and deliver every resource. Details in `docs/research.md`.

## Implementation

`services/map/scanner-visibility.ts` contains only the shared rule: `getUserScannerCoverages`,
`getResearchModifiers`, `isPointVisible` (squared distance without a root), `visibleChunkBounds` and
`scannerChunkBounds`. Object services load their data themselves; there is no second distance formula
in SQL, bots or frontend.

- **Static objects:** PostgreSQL narrows down to camera view ∩ scanner bounding boxes via chunk
  indexes, then the API process checks the exact circle. Without an intersection the query is
  skipped.
- **Detail access:** load by primary key, then check the point.
- **Trips:** Start and target coordinates are stored when the trip is created. The current position
  is interpolated from the time for each response; active trips are read through a partial index on
  `status = 'traveling'`. Positions are not written to the database continuously.
- **Frontier:** Sectors and station slots are public world metadata. `GET /world/sectors` returns all
  sectors, all slots with their state (free, reserved, occupied; occupied with station name and owner
  kind, reserved without mission or owner; free and reserved ones only with Colony Logistics) and the
  unknown edge coordinates. SQL determines these through the four neighbors of each sector
  (`NOT EXISTS`, nearest 32 targets). Drone and Settler do not depend on object visibility.

`getUserScannerCoverages` (`services/station/scanner-coverage.ts`) keeps the list of circles of each
alliance in the memory of the API process. Every request reads `alliances.coverage_version` by
primary key and reloads if the version does not match. The version comes from a sequence and changes
in the same transaction as the coverage: station founded or destroyed, scanner finished, Sensor
Arrays finished, member joined, left or removed (`touchAllianceCoverage`). Measured with 20 members ×
4 stations and 20,000 asteroids: `GET /world/chunks` 57 ms p95 for a member, 87 ms without an
alliance. Overlapping chunk ranges are therefore not merged.

A materialized current trip position, a `VALUES` CTE for many stations, GiST or PostGIS come only when
measurements demand it: more than 10,000 active trips, `GET /world/trips` above 100 ms p95 or a
dominant trip scan in `EXPLAIN ANALYZE`.

## Deliberately postponed

- stealth, sensor signatures and different detection quality;
- historical contacts or a persistent radar log;
- radar jamming, nebulae and sector-dependent modifiers.
