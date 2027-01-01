# Concept: making combat visible

Status: implemented, all slices. Concept and decisions from 2026-12-24. Backlog item 8 in the
[design compass](./design-compass.md#backlog).

## Goal

When a fleet arrives at a station, the map shows a combat instead of just a line in the logbook. The
closer you zoom in, the more you recognize: first that there is fighting, then who has the upper hand,
then which ships are fighting.

## Starting point

- **A combat has no duration.** The server decides it on arrival in one step: the stronger side wins,
  the loser loses everything, the winner a share. The survivors fly back immediately.
- **The combat report already contains almost everything:** fleet sent, docked ships, losses per ship
  type on both sides, loot, integrity damage, destruction, arrival time.
- **The map already draws fleets as wedges** of arrowheads, separated into light and capital ships.
- **Combats are rare.** In the playtests each bot starts about one attack per day. Whoever only looks
  by chance almost never sees one.

## Basic decision: replay instead of simulation

The scene replays the finished report, for 30 to 90 seconds depending on fleet size
([duration](#duration)), beginning at the arrival time. It changes nothing about the result and
recalculates nothing. Same report, same scene: the randomness for movements comes from the combat ID.

- **Live:** Whoever has the map open sees the combat at the arrival time.
- **Watch again:** In the combat report, **Watch battle** starts the same scene at the station.
  Without this button, evening players would get nothing out of it, so it belongs in the first cut.
- **Return flight:** According to the server the survivors are already on their way. The wedge of the
  return flight is hidden during the scene and then appears at its real position.

A real combat duration with intervention would be a new game rule with consequences for balance, locks
and offline players. That is explicitly not meant here.

## Zoom levels

Four levels that cross-fade softly, as the asteroids already do today. The map zooms from 0.06 to 4.

| Level         | Zoom       | What you see                                                                 | Question it answers          |
| ------------- | ---------- | ---------------------------------------------------------------------------- | ---------------------------- |
| 0 Symbol      | under 0.15 | Two arrowheads against each other, pulsing, always the same size on screen   | Where is there fighting?     |
| 1 Fronts      | 0.15–0.8   | Two swarms of arrowheads, lines of fire, explosions, one side is thinned out | Who is winning?              |
| 2 Silhouettes | 0.8–2      | Every ship with its own shape and size, wrecks drift                         | What are they fighting with? |
| 3 Details     | above 2    | Engines, bow guns, shield hits, hulls break apart                            | Fun to watch                 |

Colors as on the map: own attacks orange, defenders blue, hostile fleets red. The color always tells
the side, never the ship type.

## Silhouettes

Own, plain and angular vector shapes from above, not scaled-down images:

- The existing ship images are scenes in an oblique view with a background. They can neither be
  rotated nor scaled down cleanly.
- At zoom 2 a Merlin is only about 18 pixels long. Only the outline counts there.
- A shape of 6–18 points per half can be drawn in any side color, rotated and broken apart.

**Rule: one ship, one feature.** Every shape has exactly one peculiarity that remains even at 16
pixels. The role is in the shape family:

| Family               | Ship      | Feature                                   | Length |
| -------------------- | --------- | ----------------------------------------- | ------ |
| Fighters, pointed    | Merlin    | Arrow with a long nose, fins at the back  | 9      |
|                      | Comet     | wide triangle, flaps at the stern         | 11     |
|                      | Javelin   | forked bow with a railgun                 | 13     |
|                      | Sentinel  | shield plates in front of a small hull    | 14     |
| Heavy ships          | Ares      | one giant gun with rings                  | 22     |
|                      | Hammer    | hammerhead on a narrow stem               | 26     |
| Capital ships        | Nova      | ram bow, armored shoulders                | 28     |
|                      | Horus     | three pointed hulls side by side          | 40     |
|                      | Reaper    | scythe: one blade, one short claw         | 54     |
| Work, blunt          | Mole      | beetle on four legs                       | 10     |
|                      | Titan     | bridge on wide legs                       | 20     |
|                      | Collector | open cage, cockpit on one side            | 10     |
|                      | Reclaimer | floating dock with an open bay            | 20     |
| Cargo and settlement | Courier   | narrow nose, crates, wide stern           | 10     |
|                      | Hauler    | rows of containers, high bridge at stern  | 22     |
|                      | Settler   | glass dome, habitat ring around the waist | 26     |

Length in world units; for comparison, a station measures 44–128 at its core. The order follows the
crew, but compressed: the Reaper needs 60 times as much crew as the Merlin and is six times as long.
Miners and freighters need a shape because all docked ships take part in the defense.

**More depth without images:**

- **Dark hull, colored edge,** as soon as a ship is large enough. This way the Reaper looks like a
  colossus and not like an orange blot.
- **Engine flame** at the back so that the direction of flight is clear at once.
- **Fragments from the same shape:** A destroyed ship is split along a line, the halves drift apart in
  gray. No additional image per ship.
- **Weapons by size:** Fighters shoot short thin lines, capital ships rare thick beams, Hammers drop
  bombs on the station.

**Use beyond combat:** The same shapes can replace the arrowheads of flying fleets when zooming in and
serve as symbols in the Fleet tab, the launch dialog and the combat report. This way everyone sees
them daily, not only in combat.

**Reference.** The shapes follow our own ship images: symbol and image show the same feature. Reaper
and Collector are asymmetrical, as in their images.

## Course of the scene

| Share   | Phase    | Picture                                                                        |
| ------- | -------- | ------------------------------------------------------------------------------ |
| 0–10%   | Approach | The wedge breaks up, defenders undock from the station                         |
| 10–75%  | Exchange | Shots, losses spread evenly, small ships first                                 |
| 75–88%  | Decision | the last ships of the loser fall                                               |
| 88–100% | Fade-out | Bombers hit the station, loot is loaded, fragments drift away from the station |

### Duration

**30 seconds up to 10 ships, then 10 seconds more per doubling, at most 90.** All ships of both sides
are counted.

| Ships    | 10   | 20   | 40   | 80   | 160  | 320  | 640 and more |
| -------- | ---- | ---- | ---- | ---- | ---- | ---- | ------------ |
| Duration | 30 s | 40 s | 50 s | 60 s | 70 s | 80 s | 90 s         |

- Per doubling and not per ship, otherwise a combat with 300 ships would run for a quarter of an hour.
- The shortest return flight to the nearest station slot takes around 7 minutes even with warp. So the
  scene is always over before the survivors are home.
- **Watch battle** offers double speed and skipping.

- **Fatal hit:** Every loss is visibly shot down by an opponent still alive or by the station. The
  losses are in the report, the scene only picks the shooter for them.
- **Explosion:** flash, sparks and shock wave. Capital ships burn for just under a second first.
- **Station defense** visibly joins in the shooting and is never destroyed, exactly as in the rule.
- **Nobody there:** If the attack meets no ships, the scene lasts only 12 seconds.
- **Destruction:** If integrity falls to 0, the station breaks apart at the end.
- **Debris:** The debris field from the combat appears only with the fade-out.
- **Large fleets:** Up to ten ships of a type one to one, above that growing ever more slowly, as with
  the wedges today. At most about 60 ships per side. Every type is represented by at least one ship,
  the real numbers are in the report.
- **Several waves** at the same station run one after another. If the next one arrives while one is
  still running, the running one is played to its end faster.
- **Reduced motion:** Whoever has set this in their system sees a still image with the result.

## Who sees what

The scene never shows more than the report. Filtering happens on the server.

| Viewer                                 | View                                                        |
| -------------------------------------- | ----------------------------------------------------------- |
| Attacker with survivors                | both sides completely                                       |
| Attacker, everything lost              | own ships; opponents only as muzzle flashes out of the dark |
| Defender                               | both sides completely                                       |
| Alliance of a participant              | like this member                                            |
| Others with the station in the scanner | symbol, nameless swarms by size class, rough direction      |
| Others without scanner                 | nothing                                                     |

## Technology

- **Files** in `apps/frontend/src/features/map/world/`: `battle-scene.ts` (pure scene),
  `fleet-layout.ts` (visible ships and formation, also for flying fleets), `battle-player.ts` (what
  runs when: live, waves, replay), `CombatLayer.ts` (drawing) and `ship-sprites.ts` (texture atlas).
- **Shapes as data** in one file, keyed by the ship key. A test ensures that every ship has a shape.
- **One texture atlas** from the shapes on first need, after that only tinted sprites. The existing
  measurement test for `TripLayer` (drawn shapes instead of time) is the model for the limit.
- **Scene as a pure function:** `(report, second) → positions, shots, losses`. This way losses and
  winner can be tested without graphics: at the end the visible survivors match the report in
  proportion.
- **Server:** `GET /world/combats` lists the combats of the last 105 seconds in the map view. Whoever
  may read the combat report gets exactly this report; everyone else with the station in the scanner
  only location, winner, size classes and the approach direction in 45° steps. The map asks at the
  pace of the trips (every five seconds and after every arrival).
- **Duration** is `battleSeconds` in `@orions-frontier/game-config`.

## Implementation in slices

1. **Shapes:** 16 silhouettes, preview page for approval. You decide before building continues.
2. **Scene** as a pure function with tests.
3. **Map:** levels 0–2, live and through **Watch battle**.
4. **Other viewers** with a filtered endpoint. A fixed part of the feature.
5. **Details:** level 3, station hits, destruction, fragments.
6. **Shapes everywhere:** flying fleets, Fleet tab, report.

After slice 4 the feature is completely usable. It changes no game rule and needs no migration.

## Decisions

Confirmed on 2026-12-24:

- **Style:** plain and angular, without many inner lines.
- **Foreign combats** are seen by everyone with the station in the scanner, anonymously as under
  [who sees what](#who-sees-what).
- **Duration** depends on the number of ships and is longer than 20 seconds.

## Open question

**Give away the result?** During the live scene the logbook continues normally, so it reveals the
outcome. Delaying it would keep the suspense but also hold back important information.
