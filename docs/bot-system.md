# Bot system

Status: step 1 (believable inhabitants) complete – `goal_v1` active.

Bots bring life to the same persistent world as players. They own normal users, stations, resources,
buildings, ships and trips. Only the small controller that picks the next action is bot-specific.

```text
Player -> HTTP route ----+
                         +-> Domain service -> PostgreSQL -> Simulation
Bot -> Decision ---------+
```

## System contract

- The bot credits no resources and creates no ships outside the regular queues.
- It shortens no travel, build, research or mining time.
- Ownership, visibility, unlocks, costs and capacities are checked by the same domain service as for
  a player action.
- Each due decision triggers at most one successful action.
- Without a valid action the bot waits, with no compensation.
- An atomic claim on `nextDecisionAt` prevents duplicate decisions.

The persistent controller stores the user, strategy, profile, the time of the next decision, a
compact active goal, the block counter and the last decision. Snapshots, action queues, goal JSON,
behavior trees and a separate bot process are not needed.

## Strategy `goal_v1`

The goal-driven strategy uses twelve goal types, four profiles and a weighted score function.
Candidate generation and scoring live in `apps/api/src/services/bot/goal-driven-v1.ts`. Candidates
and steps per goal family live in `apps/api/src/services/bot/goals/` (`economy`, `research`,
`expansion`, `military`, `conflict`, `salvage`, `onboarding`; shared helpers in `shared.ts`).

### Profiles

| Profile       | futureWeight | riskWeight | Colonization factor | Aggression factor |
| ------------- | -----------: | ---------: | ------------------: | ----------------: |
| Industrialist |          1.0 |        1.3 |                 0.8 |               0.5 |
| Pioneer       |          1.1 |        1.0 |                 1.5 |               0.7 |
| Technocrat    |          1.5 |        1.0 |                 0.9 |               0.8 |
| Warlord       |          0.9 |        0.7 |                 0.8 |               1.5 |

Every profile can choose goals of all categories. The category weights of the profile are only
starting weights; each bot learns its own weights (`bot_controllers.category_weights`, `null` =
starting weights):

- completed goal: category +0.10
- goal released after five `blocked` intervals: category −0.15
- every `saving` interval of the active goal: category −0.03
- afterwards every category moves 2% back towards its starting weight per decision; limits 0.4–2.0

This way need and opportunity (`baseNeed`, `opportunity`) displace a stagnating goal without the
profile losing its play style.

### Twelve goal types

| Goal type             | Category  | Description                                              |
| --------------------- | --------- | -------------------------------------------------------- |
| `stabilize_station`   | economy   | Assign an available miner, otherwise build Mole, storage |
| `increase_income`     | economy   | Build up three Moles and one Titan                       |
| `increase_capacity`   | economy   | Upgrade Warehouse, Dock or Hangar at a bottleneck        |
| `research_technology` | research  | Research, preferring unlocks and expansion               |
| `explore_sector`      | expansion | Discover a Frontier sector by expedition                 |
| `establish_colony`    | expansion | Found a colony in a discovered sector                    |
| `fortify_station`     | conflict  | Fortify the station with defense upgrades                |
| `build_strike_force`  | conflict  | Build combat ships for an attack target                  |
| `raid`                | conflict  | Fly an opportunistic attack on a visible station         |
| `retaliate`           | conflict  | Retaliate against a known attacker                       |
| `salvage`             | economy   | Send a Collector to visible debris by mining assignment  |
| `onboarding_mission`  | economy   | Fulfil the current beginner mission, before all others   |

Maintenance runs before the goal step without a goal type of its own: assign free miners and, with
several stations, balance stocks by Courier (`goals/logistics.ts`).

The decision tick provides the beginner mission after completed missions have been collected. Its
goal is scored so high that it beats every other; its reward finances the next step. A completed
mission that cannot be collected yet (for example with full storage) creates no goal. Research
missions first start the missing prerequisite research; “distribute miners” recalls one miner when
all of them are on one resource, and free miners prefer a resource that is not being mined yet.

### Dock and Hangar

Bots count crew like players, per building: miners, freighters and Collectors need places in the
Dock, warships in the Hangar. A ship that finds no place leads to an upgrade of its own building; a
full Dock never holds back the strike force and a full Hangar never the miners.

### Bombers

Bots raid with fighters only. A `warlord` takes its docked bombers along when it retaliates against a player
whose attack was the first between the two in the last 48 hours. Bots retaliate at all only within these 48
hours. It aims at the station defense while the scanner shows any, then at the highest building, never at
the Core. Bots repair lost levels like players: half the resources, the full time. Bots do not build bombers
yet.

### Goal commitment

An active goal stays committed until another goal scores at least 25% higher, the goal is completed
or five consecutive decision intervals were `blocked`. `saving` and `waiting` keep the goal and count
neither as progress nor as a block. The active goal gets a commitment bonus of 25 points, which
fades to 0 within 30 minutes without progress; progress of an earlier goal does not count.

### Several stations

Each station uses its own local resources, ships and reserves. Profiles, goal scoring and conflict
history are account-wide.

### Resource paths

A bot does not only judge whether it already owns the cost of the next step. For every missing
resource there must also be a visible deposit that is not exhausted yet and a usable miner path: a
miner that is free or under construction, or a mining assignment that already fits. If a miner is
free, it is sent specifically to a deposit that supplies a missing resource for the active goal.
Without a supply path, a goal is not treated as permanent `saving` but is discarded, or released
after the block limit. The required amount must also fit completely into the local resource storage;
a deposit alone does not make costs above the current storage capacity reachable.

The choice of asteroid considers distance, delivery rate and the share that the particular station
can still store. A full Carbon storage therefore rules out Carbon deposits but does not prevent
mining a resource that can still be stored. If a single stock rises above 85 percent, a reachable
Warehouse upgrade gets a high goal priority regardless of level. After a capacity upgrade the
specific bottleneck is evaluated again; if it is resolved, or another reachable bottleneck takes
precedence, the previous capacity goal is completed.

### Mobile reserve and expansion

A productive station with at least three miners always keeps one free mobile miner back. During an
active expedition or colonization goal, the last free miner is not assigned to mining automatically
either. The goal prepares its requirements through the normal player actions: an expedition only
saves up the cost of the drone, a colony needs a Settler (upgrading buildings if necessary and
building it) and the minimum cargo. If Long-Range Survey is missing or the station limit is reached,
no expansion goal is created; the research goal then prioritizes exactly this research. Locked ships
(Titan, fighters) likewise lead to research instead of a build order. `increase_income` upgrades the
Shipyard for the Titan itself and steps back only when nothing but research is missing. For this, the
station choice may pick an own station without a currently free ship as long as this preparation path
is reachable.

Warlords without a visible foreign contact prioritize scanner and exploration. The search is limited
to two completed expeditions per own station; a new colony extends the budget. As soon as a foreign
station is visible, this contact bonus ends and the bot scores growth, defense and conflict normally
again. Only expedition missions that were actually completed, from the persistent mission history,
are counted.

## Execution

The world tick inside the API first processes due trips, upgrades and build orders, then world
missions and bot decisions. `nextDecisionAt` stays in PostgreSQL so that a restart resets no bot. A
real-time tick decides at most 20 due bots, the longest waiting first; the others stay due and follow
in the next tick. Expected domain errors lead to a new attempt only at the next regular time; an
unexpected error counts like `blocked`, so a goal that keeps failing is released after the block
limit.

## Visibility

Inside an own scanner circle, foreign stations are visible, as are low-information radar contacts
with current position, direction of movement and rough signature. Route, group size, cargo, stocks,
build orders and internal decision reasons stay hidden. The world projection filters on the server;
the frontend is not a security boundary.

## Extension rule

A new bot ability is added only when:

1. the player mechanic and its domain service exist;
2. time, costs, result and competition are secured by transactions;
3. UI and a behavior test cover the player path;
4. the bot can call the same service without special rules.

Further strategies, trade, operating costs and diplomacy stay out until there is a concrete gameplay
need. `goal_v1` can carry out economy, research, exploration, colonization, combat and salvage
through the respective player services.

## Required checks

- Bots cannot bypass foreign ownership and visibility rules.
- Parallel ticks create at most one decision.
- Restarts catch up on overdue decisions exactly once.
- Bot mining, construction, upgrades, research, world missions, combat and salvage use the same data
  and costs as player actions.
- Resources come only from the starting equipment and regular deliveries.
- Public world responses contain no private economic data.
