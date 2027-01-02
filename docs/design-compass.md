# Design compass

Status: decision on direction, basis for balancing and new systems.

## Vision

Tribal Wars in space: players spread out with several stations, exploit asteroids, hold territory and
destroy enemy stations. The live map shows the economy and the war like a factory you enjoy watching.

## Three pillars

1. **Territory and destruction (Tribal Wars).** PvP is core. Stations are not taken over but
   destroyed. A player with only one station can be out. Expansion is a survival strategy.
2. **Watching the factory (Factorio, Dyson Sphere Program).** Assignments run automatically and
   visibly. There is always a sensible next step.
3. **Every play style counts (Pennergame).** Looking in every 10 minutes, every few hours or once in
   the evening must each work. Active players win through combat and decisions, not through diligent
   clicking.

## Core loop

Explore → choose an asteroid → assign miners → resources flow → upgrade the station → found a new
station → defend or attack fields and stations → ranking.

Reward chain from the player's view: win battles and hold territory → station grows → rank rises.

## Rules for actions

Every player action needs:

- **a decision:** at least two sensible options (near and safe versus far and rich);
- **a visible result:** on the map, the station or the ranking;
- **a noticeable yield:** a delivery must count relative to the next goal.

Sending more miners to the same target is not a decision but execution.

## Session rhythm

| Play style      | Looks in      | What moves them forward                                       |
| --------------- | ------------- | ------------------------------------------------------------- |
| Active          | every 10–30m  | battles, raids, quick replanning, short upgrades              |
| Occasional      | every 2–4h    | new assignments for exhausted asteroids, medium upgrades      |
| Evening/morning | 1–2 × per day | storage lasts overnight, long upgrades, the defense is set up |

The lever: storage capacity (Warehouse) decides how long you can be away without losing income. So
players choose their own rhythm, similar to the collecting duration in Pennergame.

## Target numbers

Targets the balancing is measured against (for the starting phase, to be checked by playtest):

- One round trip of a starting miner covers about 15–30% of the next Core upgrade.
- With the starting fleet the first Core upgrade is affordable after about 10–15 minutes.
- A miner round trip takes about 15 minutes in the starting phase, matching the active rhythm.
- An occasional player can reach the second station after 1–2 days.
- A small asteroid lasts a starting miner at least one night, a large one a week or longer.
- A salvager mines more slowly than the miner of its class because wrecks are richer: Collector
  500/h (Mole 600, 250 cargo in 30 min), Reclaimer 1,400/h (Titan 1,600, 800 in 34 min).

Current state: A Mole brings 100 per round trip of about 13–18 minutes in the starting area (cargo
100, miningRate 600/h, 10 minutes of mining). Core level 2 costs 470 Carbon and 320 Titanium, level 3
costs 740 and 500. One delivery covers about 13% and 8% of that, which is below the target of 15–30%.
It stays that way because the rewards of the beginner missions fill the gap (decided on 2026-12-28).
Asteroid stocks were tripled along with the mining output, so that the starting area and the sector
last as long as before. Previously: 20 per round trip of about 8 minutes, about 5% of an upgrade.

Storage: Warehouse capacity now grows by a factor of 1.45 per level from 5,000 instead of linearly
from 1,500. Before, the next upgrade no longer fit into storage from level 11 on, a hard softlock, and
storage was full after about 2 hours at every level. Now it lasts at least 7–9 hours when it keeps
up with the fleet, and much longer at high levels (details in `docs/station-capacities.md`).

Playtest (2026-10-29, three seeds over 24 h and one seed over 72 h, 16 bots each): Mining output about
doubled compared with the July baseline, and storage loss fell from 12% to below 1% of the mined
amount. Bots found their second station after 31–52 hours (median 42), within the target range. The
third, however, follows only 12 hours later in the median, because the main station has grown a lot
by then. New colonies become stable within 19–74 minutes. Attacks only begin after the 24-hour
protection; the 72 h run had 57, of which 46 were won.

## Decisions

### Destroying a station

- Every station has an **integrity** of 100. At 0 it is destroyed.
- Only a **bomber** lowers integrity. It is expensive and slow and only has an effect if it survives
  the battle. So the defense has to fall first.
- Surviving bombers lower integrity by at most 20–35 per wave, less the higher the buildings are (fixed
  formula, see the [spec](./station-destruction.md)), so it takes several waves. Each wave also aims at a
  building or the station defense and shoots levels off; those come back at half the price.
- Integrity regenerates slowly (proposal: +1 per hour). Destruction therefore needs coordinated
  attacks within a time window, and the defender has time to react.
- What remains is a debris field as after a battle: the stock and part of the resources built into
  the station.

### Asteroids

- For now asteroids are only sources of resources, not claims.
- Several players can mine the same asteroid. The competition is emptying it together.
- Warships do not fly to asteroids. Conflict happens at stations.
- "Holding territory" therefore means placing stations close to rich fields and defending them.

### Active players

- No mechanical yield bonus for being active. The only exception:
  [daily contracts](./daily-contracts.md), at most three per day and together about a sixth of a
  day's income.
- The advantage of active players comes only from being able to react: seeing incoming attacks and
  defending, replanning assignments, attacking opponents whose storage is full.
- For that, incoming attacks have to be visible early enough.

### Wrecks and planets

- **Stars** are purely visual, one star per sector from the seed, without any effect for now.
- **Wrecks and ancient structures** are created with the sector and behave like asteroids: whoever
  has them within scanner range can empty them completely. Several players may salvage at the same
  time. Salvagers are the role for wrecks and battle debris: salvage works like mining (assignment,
  mining at a mining rate, looping until empty), only without flying on to the next target
  automatically. Miners do not work wrecks and debris, salvagers do not work asteroids. All values
  are starting values, to be checked by playtest.
  - **Freighter wreck** (broken hull, drifting containers): 0–4 per sector, also in the starting
    world. Small ~5,000–15,000, medium ~15,000–40,000, large ~40,000–100,000 (five times as much
    since the [resource supply plan](./resource-supply-plan.md)). Three content classes:

    | Class     | Content                                                      | Share |
    | --------- | ------------------------------------------------------------ | ----- |
    | normal    | Carbon, Titanium, Hydrogenium                                | 70%   |
    | rare      | Kyber and/or Astatine, with one of the base resources absent | 25%   |
    | very rare | only Kyber and Astatine                                      | 5%    |

    Since the resource supply plan the classes also apply in the starting world.

  - **Station ruin** (ring segments, dead solar wings): in about 9% of the sectors outside the
    starting world, ~100,000, about 50% of it Kyber or Astatine. An ancient civilization mined the
    space around it: no asteroids appear within a radius of about 1,200 units.
  - **Ancient gate, megastructure** (huge broken ring, faint glow): in about 2% of the sectors
    outside the starting world, ~400,000, about 50% of it Kyber or Astatine. It stands alone: the
    sector has far fewer asteroids, 2–3 fields instead of 6–8 and half the background.
  - Ruin and megastructure exclude each other; freighters come on top in every sector.
  - Playtest: count over several seeds how many ruins and megastructures appear and how far they are
    from the starting world. Raised from 1% to 2% after measuring.
  - Looks as for asteroids: a `webp` sprite with a glow, and a field glow when zoomed out. About six
    new images.
    - Freighter: 3–4 variants (hull in two parts, container block, engine), angular and metal grey,
      rotating slowly. Glow by class: normal hardly any, rare in the color of the rare resource,
      very rare alternating between both colors.
    - Ruin: broken ring the size of a station with bent solar wings, dark. A faint veil of dust at
      the edge of the empty radius, and a blinking red warning light.
    - Megastructure: huge broken ring with a faintly pulsing glow inside, visible when zoomed out
      as well.
    - Open: whether a discovered sector with a megastructure glows faintly in public. Its existence
      would then be public sector metadata, but not its position; to be decided after the playtest.

  For comparison: a large asteroid holds 200,000–300,000. Technically a wreck is an asteroid with a
  form of its own (`asteroids.kind`), just like battle debris.

- **Planets** (removed for now, open whether they fit the philosophy of the game) are a never-ending
  source of one base resource but yield less than asteroids. Every sector has 1–3 random planets, also in the starting world:
  - Ringed planet: purely visual, an existing belt field is drawn as a ring around it;
  - Ice planet: Hydrogenium;
  - Rocky planet: Carbon;
  - Lava planet: Titanium.

## Backlog

Open work and ideas are cards on the [project board](https://github.com/users/momoathome/projects/2). It is private, so
only the operator can open it. This document keeps the direction, the rules and the decisions; the plans in `docs/` keep
the details of a feature.

- **Columns:** Idee (noted), Zu klären (wanted, with open questions), Bereit (can be built), In Arbeit, Fertig.
- **A card** holds the idea, the reason, the context, what is decided and what is still open.
- **Numbers:** older plans speak of "backlog item 5"; the card names its former number. Finished items have no card, their
  plan says what was built.
- **For agents:** read the board with `gh project item-list 2 --owner momoathome --limit 200 --format json`. Never copy card
  texts into public places such as issues, pull requests or this repository without the operator's approval.
