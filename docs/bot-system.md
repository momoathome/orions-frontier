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
- Each due decision triggers at most one successful action per own station; one miner flight may come
  on top of it.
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

| Profile       | Payback horizon | Miner share of crew | Defense target | Raid pays for its fleet within | Warships, share of wealth | Retaliation may cost |
| ------------- | --------------: | ------------------: | -------------: | -----------------------------: | ------------------------: | -------------------: |
| Industrialist |            36 h |                80 % |             80 |                      6 flights |                      0.25 |                  2 h |
| Pioneer       |            24 h |                70 % |             50 |                      6 flights |                      0.25 |                  3 h |
| Technocrat    |            24 h |                70 % |             50 |                      6 flights |                      0.25 |                  3 h |
| Warlord       |            12 h |                55 % |             50 |                     20 flights |                         1 |                  8 h |

Horizon, miner share and raid profit vary by up to ±15 % per bot, fixed by the hash of its user id, so
that two bots of one profile are no twins.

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
| `increase_income`     | economy   | Build the miners that pay for themselves soonest         |
| `increase_capacity`   | economy   | Upgrade Warehouse/Hangar at a bottleneck                 |
| `research_technology` | research  | Research, preferring unlocks and expansion               |
| `explore_sector`      | expansion | Discover a Frontier sector by expedition                 |
| `establish_colony`    | expansion | Found a colony in a discovered sector                    |
| `fortify_station`     | conflict  | Fortify the station with defense upgrades                |
| `build_strike_force`  | conflict  | Build combat ships for an attack target                  |
| `raid`                | conflict  | Fly an opportunistic attack on a visible station         |
| `retaliate`           | conflict  | Retaliate against a known attacker                       |
| `salvage`             | economy   | Send a Collector to visible debris by mining assignment  |
| `onboarding_mission`  | economy   | Fulfil the current beginner mission                      |

Maintenance runs before the goal step without a goal type of its own: prepare for an incoming attack,
assign free miners, move miners to a scarce resource and, with several stations, balance stocks by
Courier (`goals/logistics.ts`). Sending or recalling miners leaves the interval to the goal; every
other maintenance action takes it.

The decision tick provides the beginner mission after completed missions have been collected. As
long as its next step is at hand or at most an hour of saving away, it beats every other goal; its
reward finances the next step. A longer wait competes normally, so the economy can grow first. A
completed mission that cannot be collected yet (for example with full storage) creates no goal. Research
missions first start the missing prerequisite research; “distribute miners” recalls one miner when
all of them are on one resource, and free miners prefer a resource that is not being mined yet.

### Goal commitment

An active goal stays committed until another goal scores at least 25% higher, the goal is completed
or five consecutive decision intervals were `blocked`. `saving` and `waiting` keep the goal and count
neither as progress nor as a block. The active goal gets a commitment bonus of 25 points, which
fades to 0 within 30 minutes without progress; progress of an earlier goal does not count.

### Investments

`goals/investment.ts` decides whether one more miner is worth it: weighted, storable yield per hour
on the best visible deposit against the price of the ship and its share of the next Hangar level. A
deposit that would be empty within a day counts less. The bot buys the option with the shortest
payback in batches of up to ten, raises the Hangar once the crew is used up and stops when nothing
pays off within the horizon of its profile and strength. Research that raises the income is rated by the same
payback. Every `reason` names the calculated hours. While more than a tenth of the miners stand idle,
no new one is bought.

With a free building slot and idle stock the cheapest building grows as well, even without a
bottleneck. It costs at most a quarter of the stock and never goes ahead of a Hangar or Shipyard the
income is waiting for.

Research is rated by its share of the stock, so that a rich station still reaches the late tiers. If
the next Warehouse or Hangar needs a resource the station cannot see yet, the research that reveals it
comes first; a full Warehouse that cannot grow for that reason no longer holds the goal.

Miners fly in groups: a deposit is rated by what it brings the whole group and takes no more ships
than it feeds for six hours. Freshly built miners wait for the rest of their order until a tenth of
the fleet is ready.

### Warp

With Warp Drive a bot warps every kind of flight a player can warp, through the same services and for the same Hydrogenium
(`goals/warp.ts`). What the goal of the station saves for stays in stock. Otherwise it depends on the flight:

- **Mining:** if the ore that warp adds per hour is worth more than the Hydrogenium it burns, and stock and mining
  cover it until the next visit. For a Mole that holds to a distance of about 2,000 to 3,000. A group that left before the
  research is recalled once to start again at warp, but only if it docks before the bot leaves. The value of a further miner
  and the payback of Warp Drive itself count warp as well.
- **Raids:** if the raid still pays with the fuel deducted and brings more per hour of the fleet. A retaliation may cost
  losses and fuel together up to the limit of its profile.
- **Settlers, drones, transports, salvage:** from 15 minutes of flight on, where the departure dialogs of the players tick warp
  too. A transport to a station that is short of the cargo warps at any distance.

### Strength

Every bot has one of three strengths, stored in `bot_controllers.strength` and independent of its profile.
Most are targets, a few are to be feared. A new bot gets the strength that lags furthest behind the mix. The quality of the decisions is the same for
all; only the growth differs (`STRENGTH_PARAMS` in `profiles.ts`):

| Strength | Share | Looks in every | A miner must pay for itself within | One more station per |
| -------- | ----- | -------------- | ---------------------------------- | -------------------- |
| Weak     | 60 %  | 4 h            | 5 h                                | 7 days of age        |
| Even     | 30 %  | 2 h            | 12 h                               | 60 h of age          |
| Strong   | 10 %  | 30 min         | the horizon of the profile         | research limit only  |

Fewer visits and fewer miners mean less income, and that slows buildings, research and fleet as well.
An even bot is meant to keep up with an active player; no playtest has confirmed these values yet. The playtest report names the strength of every bot and
`scripts/compare-playtests.mjs` compares them.

### Arrival and placement

One bot arrives every 12 hours, whether or not any are missing (`provision.ts`), until the upper limit of 100 is reached.
Interval, limit, mix and the share that settles near players are in the one row of `bot_settings`. The tick claims the due time first,
so no arrival happens twice, and after a downtime one bot arrives, not several. A new player's first station brings two bots into
reach, a weak one and one by the mix.

Where a bot settles is in `placement.ts`, drawn from the world seed and the number of the arrival:

- Only on a free slot, and only if two others in the sector stay free for players. Colonies of bots keep the same rule.
  Bots never open a sector.
- Three of four arrivals go near stations of players seen within seven days. Groups of players attract the most; bots
  within 4,000 lower the attraction. The fourth goes anywhere.
- No strong bot settles within 6,000 of a player who joined less than three days ago.

A bot without a station and without a settler on its way loses its controller and decides no more.

### Operator controls

The admin panel (World & bots → Bots) changes how bots arrive, adds up to 20 at once, near players, anywhere or on a chosen slot, and
changes the strength or the profile of a single bot or removes it. Removing uses the same steps as deleting an account and is refused
while an attack on or from the bot is under way. Every action is in the admin log, with old and new values
(`services/admin/bot-actions.ts`). Lowering a value removes no bot.

### Visits

A bot is not online all day. It looks in, decides about once a minute for 15 minutes and leaves until
its next visit (`visits.ts`). The first visit starts when it joins; later ones start up to a quarter of
their interval late, fixed per bot and visit. The schedule needs no stored state. While the bot is
away its ships and queues work on, its stock grows and it answers no attack.

When neither the goal nor a side step finds anything to start, the bot fills its queues for that time
(`queue-ahead.ts`): up to three ship orders, research jobs and building or defense jobs each. They go
through the queues players use, are paid at once and leave alone what the goal has saved.

### Side steps

While the active goal only saves, waits or is blocked, the bot uses the decision for the next best other goal.
The side step never touches what the goal has already saved; the only exception are miners that pay
for themselves before the goal becomes affordable. It counts as no progress, so the commitment of
the stalled goal keeps fading.

### Combat

- Before goals are scored the bot loads the **attack forecast** for at most three targets
  (`goals/raid-plan.ts`), the same one a player sees. It raids only if the lower end of the loot,
  losses deducted, pays for the ships it sends within the number of flights its profile accepts, and
  never with fewer than three ships.
- The fleet grows with the wealth of the station (an hour of income and a fifth of the stock), up to
  the crew its miners leave free.
- An attacker reckons with more than the forecast shows: the fighters it estimates from the visible
  traffic and, at the top traffic tier, from the visible Hangar, a target with the same defense
  research as its own, and one quick order of ten Merlins. Battle reports of the last 72 h only raise
  that estimate, because targets rearm after a battle: a higher station defense, the fleet that beat
  the last wave, and a fifth more than a wave that was lost.
- A raid that is expected to cost more than half of the ships sent is not flown; retaliation may.
- It sends every fighter above its reserve (15 % for a Warlord, 40–50 % for the others), and none while
  an attack on that station is on its way.
- A bot answers an incoming attack once, when it first sees it: at most ten warships or a defense level
  that stand in time. If it is away, that is at its next visit, or never if the attack lands before. The attacker stays unknown until the battle, as for a player.
- For a day after an attack the defense target follows the strength of that attacker.
- **Players are not raided:** bots start fights only with other bots, which the map marks as such. They
  strike back at a player who attacked them within the last day. In a playtest the synthetic players
  are run by bots as well and count as bots here.
- **Fairness:** an owner who was raided successfully is left alone for 24 h, and an owner
  with less than half of the bot's Influence is not raided at all. The bot reads the same totals as
  the public ranking. Retaliation is exempt from the Influence rule.

### Alliances

Bots form alliances only among themselves (`company.ts`), through the services of the players, as the first thing they do on a visit:

- A bot older than 24 h applies to the bot alliance with room whose founder lives nearest, within 12,000. If there is none and
  at least two other free bots live in reach, it founds one under a name from a fixed list. Otherwise it stays alone. A founder
  still alone after a day disbands the alliance and looks again.
- The founder answers applications on its next visit. An alliance has at most 6 members, one of them strong.
- No player gets in and no bot joins players, whichever way: application, invitation or operator. There are no pacts with
  bots, and bots declare no war.
- A bot that loses its last station leaves its alliance; the founder role passes on.

**Help** (`goals/support.ts`) comes after the defense of the own stations and before the goal. A bot learns what a player in an
alliance learns: that an attack is coming, where and when, not who or how many. It sends at most 10 % (weak), 30 % (even) or
60 % (strong) of the warships above its reserve, one fleet per attacked station, and only if they land before the
attack, at warp if they must. It sends nothing while an own station is under attack. Once no attack is left it calls the fleet home.

Helpers do not strike back. Cooldown, fear and retaliation read only the bot's own battles, not the shared reports.

**War:** while an alliance of players is at war with theirs, its members are raid targets like bots. Everything else that
protects players stays: nobody below half the Influence, a day of peace after a won raid, attack protection.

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

### Expansion

An expedition needs a purpose: no known free slot for the next colony, a missing deposit or a search
for contacts. Only a Pioneer explores out of curiosity, and only at the base price. The drone may
cost at most four hours of income or a fifth of the stock. The goal prepares its requirements through the normal player actions: an expedition only
saves up the cost of the drone, a colony needs a Settler (upgrading buildings if necessary and
building it) and the minimum cargo. If Long-Range Survey is missing or the station limit is reached,
no expansion goal is created; the research goal then prioritizes exactly this research. Locked ships
(Titan, fighters) likewise lead to research instead of a build order. `increase_income` upgrades the
Shipyard for the Titan itself when that pays off. For this, the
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
