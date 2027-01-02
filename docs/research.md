# Research

Research applies to the whole account and has levels. Each column pays with its own mix of Carbon,
Titanium and Hydrogenium; Kyber joins from tier 4 and Astatine in tier 5. Ships and defenses are not
researched. They unlock as soon as the required research and building levels are reached. All
formulas are pure functions in `@orions-frontier/game-config` (`research.ts`,
`research-effects.ts`). API, bots, playtest and frontend use the same functions.

## Flow

- One research runs at a time. Research Network adds a second slot, and every further Laboratory at
  level 8 or higher adds one more (the highest one does not count).
- The player picks the paying station at the start. The costs are deducted there immediately.
- Running research can be cancelled as long as it is not due yet. The costs return in full to the
  paying station, limited by its storage space.
- Completion runs through the shared due-work query. It raises the level exactly once and sends
  `research_completed` to the account (logbook and WebSocket).
- Research survives the loss of a station and a restart.

It is stored in `user_research`: one row per account and technology, with `level`, the running
`started_at`/`completes_at` and `paid_by_station_id`.

## Tiers, costs and duration

Derivation and target times: `docs/research-costs-plan.md`.

| Tier | Gate                         | Base price | Rare on top        | Duration of level 1 at the gate lab (multi-level) |
| ---- | ---------------------------- | ---------- | ------------------ | ------------------------------------------------- |
| 1    | Laboratory 1                 | 600        | –                  | 10 min                                            |
| 2    | Laboratory 3                 | 2,400      | –                  | 28 min (18 min)                                   |
| 3    | Laboratory 5, Spectral       | 10,000     | –                  | 2.5 h                                             |
| 4    | Laboratory 8                 | 56,000     | 10% Kyber          | 7 h (4.3 h)                                       |
| 5    | Laboratory 11, Deep Spectral | 224,000    | 10% Kyber, 5% Ast. | 14 h (7.2 h)                                      |

- **Cost of a level** = base price × weight × growth, split by the profile of the column:
  Extraction 50/30/20, Sensors 20/35/45, Engineering 45/40/15, Military 25/50/25 (C/Ti/H). Rounded
  to 10.
- **Weight** by effect: Colony Logistics and Research Network 2; Parallel Construction and Parallel
  Shipyards 1.5; Warp Drive 1.25; Autonomous Rerouting, Signature Analysis and Autonomous Mining
  Fleet 0.75; Linked Alliance Scanner and Frontier Charter 0.5; all others 1.
- **Growth:** value lines in tiers 1–3 ×1.8 per level (since the resource plan, ×2 before), in tiers
  4–5 ×√2, Nanite Assembly ×1.3. Abilities have one level; only Parallel Construction, Parallel
  Shipyards and Capital Hulls have two (×1, ×4).
- **Duration:** tier minutes (10 / 30 / 180 / 580 / 1,400) × 1.5 per level. Multi-level research
  starts shorter in tiers 2, 4 and 5: 20 / 360 / 720 minutes.
- The Laboratory caps every research level at its own level. At the highest lab, every level above 1
  shortens research by 4%, at every further lab by 2%, together by at most 85% (`laboratoryBonus`).
- Lab gate, lab cap and building requirements of research use the highest level across all stations.
  Unlocks of ships and defenses use the building station.
- `researchBlockers` returns the reasons why a level cannot be started: tier gate, requirement,
  building, lab cap, maximum level. The UI shows them as chips.

## Tree

| Branch                 | T1                                 | T2                                   | T3                                                            | T4                                               | T5                      |
| ---------------------- | ---------------------------------- | ------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------ | ----------------------- |
| Extraction             | Extraction Algorithms, Cargo Comp. | Hardened Storage                     | Autonomous Rerouting, Smart Miners                            | Deep Core Drilling                               | Autonomous Mining Fleet |
| Navigation and Sensors | Ion Propulsion, Sensor Arrays      | Spectral Analysis, Long-Range Surv   | Signature Analysis, Colony Logistics, Linked Alliance Scanner | Deep Spectral Analysis, Warp Drive               | Frontier Charter        |
| Engineering            | Construction Robotics              | Fabrication Lines, Parallel Shipyard | Parallel Construction, Research Network                       | Prefab Colonies                                  | Nanite Assembly         |
| Military               | Weapons, Armor                     | Shields                              | Damage Control                                                | Fleet Coordination, Structural R., Capital Hulls | Siege Doctrine          |

Hardened Storage needs Cargo Compression 1. Every level of Fabrication Lines and Parallel Shipyards
needs the same level of Construction Robotics, every level of Shields the same level of Armor.

Value lines have 5 levels. The exact requirements and maximum levels are in `researchDefinitions`.

## Effects

| Research                 | Effect per level                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| Extraction Algorithms    | +10% mining rate                                                                            |
| Cargo Compression        | +10% cargo space (mining, salvage, loot)                                                    |
| Deep Core Drilling       | +6% delivery, the asteroid loses only the mined amount                                      |
| Ion Propulsion           | Flight time ÷ (1 + 0.1 × level)                                                             |
| Sensor Arrays            | +10% scanner range                                                                          |
| Weapons                  | +10% attack of own ships, not of the station defense                                        |
| Armor                    | +10% defense of own ships                                                                   |
| Shields                  | +20% defense of the station                                                                 |
| Fleet Coordination       | +5% crew slots                                                                              |
| Damage Control           | −40% bomber damage to own stations                                                          |
| Siege Doctrine           | +10% damage of surviving bombers                                                            |
| Structural Reinforcement | Maximum integrity 125 instead of 100                                                        |
| Prefab Colonies          | New colonies start with all buildings at level 5                                            |
| Hardened Storage         | +20% storage capacity and protected stock                                                   |
| Construction Robotics    | −6% build time of buildings and defenses, added to the Core bonus                           |
| Fabrication Lines        | −6% ship build time, added to the Shipyard bonus                                            |
| Nanite Assembly          | −5% building costs                                                                          |
| Parallel Construction    | +1 construction slot (base 1)                                                               |
| Research Network         | +1 research slot                                                                            |
| Parallel Shipyards       | +1 production slot of the Shipyard (base 1; II with Shipyard 10)                            |
| Colony Logistics         | Colonies and Settlers (with Shipyard 4), up to 2 colonies                                   |
| Frontier Charter         | +1 colony per level, 8 levels up to 10 colonies                                             |
| Long-Range Survey        | Voyager drones possible                                                                     |
| Spectral Analysis        | Kyber veins visible and minable                                                             |
| Deep Spectral Analysis   | Astatine veins visible and minable                                                          |
| Signature Analysis       | Composition and origin of approaching fleets visible                                        |
| Linked Alliance Scanner  | Alliance radar: scanner coverage of all members visible                                     |
| Warp Drive               | Warp at departure: half the flight time for Hydrogenium (see below)                         |
| Autonomous Rerouting     | Miners fly to the next suitable asteroid when theirs is empty                               |
| Smart Miners             | Miners skip veins whose resource is full in storage; if everything is full, they return     |
| Autonomous Mining Fl.    | New and free miners are assigned automatically                                              |
| Capital Hulls            | I: Ares and Nova (Shipyard 8); II with lab 11: Horus (Shipyard 12) and Reaper (Shipyard 14) |

Construction and ship build time can be shortened by at most 75%. Siege Doctrine and Damage Control
act on the wave damage after its cap of 35 and are multiplied. `researchModifiers(levels)` combines
everything; the server reads the levels fresh from the database every time it applies a rule.

## Warp Drive

- Normal flights stay free. With Warp Drive (tier 4, Long-Range Survey and Ion Propulsion 3) every
  departure dialog (mining, mission, attack, support) offers warp: flight time ÷ 2, multiplied with
  Ion Propulsion.
- Cost: 3 Hydrogenium per crew slot and 1,000 units of one leg, rounded up (`warpCost`). The Voyager
  drone counts as one crew slot. At 1 H, one Hydrogenium yielded 5–9 more resources in mining, so
  warp ran practically all the time.
- The dialog names both flight times and the cost; for mining also the cost per hour. Cargo and
  launch costs of a mission count when the stock is checked.
- Attacks and mining cycles pay for the outbound and return flight at departure in the same
  transaction. The return flight is prepaid and not refunded when ships are lost. Missions are
  one-way flights. Support warps only the outbound flight, because the recall is open.
- From 15 minutes of one-way flight time, the dialog preselects warp. If Hydrogenium is missing, it
  shows a hint and the flight goes without warp. The server rejects a request with warp but without
  the research or the fuel.
- A mining assignment remembers the choice: every cycle pays again. If Hydrogenium is missing, the
  cycle flies normally, the logbook reports the change once, and warp resumes as soon as the stock
  is sufficient. Rerouted and automatically assigned miners and bots do not warp.

## Visibility of Kyber and Astatine

- Filtering is per vein and on the server. An asteroid without a visible vein is missing entirely,
  even as an unscanned point. The displayed main resource is the first visible vein.
- Miners mine only visible veins. An assignment ends when the visible veins are empty. The asteroid
  is deleted only when all veins are empty.
- Storage, loot, debris and wrecks are not filtered: Salvagers see and recover every vein.

## Slots and limits

- **Construction slots:** Buildings and defenses of a station share the slots. Running upgrades can
  be cancelled before they are due with a full refund.
- **Shipyard:** one build queue per station. Production slots (1 + Parallel Shipyards) build in
  parallel; an order runs in the slot that becomes free first, its ships one after another. The
  Shipyard only unlocks ship classes and shortens the build time. Every order can be cancelled on
  its own; later orders move up by the time that was freed.

## Queues

- Buildings and defenses have one queue per station, research one per account. At most 10 waiting
  entries per queue, and likewise 10 shipyard orders.
- Payment happens when an entry is queued. Paid resources are safe from looting. The refund is
  exactly the amount paid, limited by free storage space.
- The same building can be queued several times in a row (Core 3 → 4 → 5). Queued levels count as a
  met requirement only within the same queue.
- An entry starts as soon as a slot becomes free, also offline at the moment it became free. The
  build time is calculated at the start.
- Removing or cancelling checks the chain again: entries that built on the removed level (Core 4
  removed → Core 5 and 6) drop out as well, with a full refund.
- If an entry cannot begin when its turn comes, it drops out with a refund and the logbook names it.
  There is no reordering. Bots do not use a queue.
- **Stations:** limit = 1 + 2 with Colony Logistics + 1 per Frontier Charter level (up to 8).
  Colonizations in flight count.
- **Expeditions:** Voyager drones need Long-Range Survey; their number is not limited, but each launch
  doubles the next price for 48 hours.

## Bots

Bots use the same service and the same blockers. The research goal prefers research that unlocks a
wanted ship (Titan, Collector, first fighter) or the next expansion, and upgrades the Laboratory or
another building when only a building level is missing.
