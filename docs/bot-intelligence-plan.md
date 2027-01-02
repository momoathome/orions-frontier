# Implementation plan: smarter, fair bots

Status: stages 0 to 4 built on 2027-01-01 on branch `feat/smarter-bots`, comparison runs under
[Results](#results). The rules in
[bot-system.md](./bot-system.md) stay in force; each stage updates that document.

## Goal

**A bot plays noticeably cleverly and fairly.** Someone watching it should understand why it acts,
and someone losing to it should see that it used the same means.

- **Clever:** it sees its bottleneck and removes it, spends on what pays back first, attacks when it
  is worth it and reacts to what happens to it.
- **Fair:** same services, costs, times and information as a player, and no piling on weak targets.
- **Not a goal:** copying the build order, pace or fleet of real players. Live data only serves as a
  plausibility check.

## What is wrong today

Found in the code and in anonymized live copies of two bots:

| Symptom                                               | Cause                                                                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Three Moles from day one on, nothing more             | `increase_income` is a fixed milestone: three Moles and one Titan (`goals/economy.ts`)                                                |
| Titan never built although its requirements are met   | `canAcquireCosts` redirects busy miners only for base resources; 50 Kyber count as unreachable while all Moles are busy (`shared.ts`) |
| Hangar stays at level 1                               | It is only raised when no crew is free, never to make room for a worthwhile investment                                                |
| A beginner mission blocks the bot for 28 and 55 hours | `onboarding_mission` scores 100 + 100 and beats everything, also while it only saves up                                               |
| One miner per asteroid, one ship per order            | Every intent uses `amount: 1`; maintenance then also takes the decision of that interval                                              |
| Raids bring almost nothing                            | The smallest sufficient group flies, loot is guessed from the visual tier, and nobody compares loot with losses                       |
| No visible reaction to an attack                      | An attack only raises the need for defense for 24 h; nothing depends on whether it is still on its way                                |

**One unfair advantage exists:** `strikeAttackTarget` in `goals/military.ts` reads
`conflictDiagnostics.protectedOwnerIds`. A player learns of attack protection only when the server
rejects the attack. Slice 0.3 removes it.

## Principles for every slice

1. **One action per station and due decision stays.** More effect comes from groups and batches (`amount > 1`)
   inside one action, not from more actions. One exception came out of the test runs: sending or
   recalling miners does not take the interval. With a large fleet it used up nearly every decision,
   so the richest bots neither researched nor built.
2. **One valuation for everything.** Resources are compared by the existing
   `BOT_RESOURCE_PREFERENCE_WEIGHTS`, investments by payback time.
3. **Same information.** A bot decides only on data that an API response also shows a player. Anything
   else may feed playtest diagnostics, never a decision.
4. **Deterministic and explainable.** No randomness outside seeds; `reason` names the deciding
   number, e.g. "8 Moles pay back in 0.9 h".
5. **No schema change.** Traits follow from the user id, and stored goals keep their
   `targetRef` format, so live bots continue without a migration.
6. **No new process, strategy or goal type** as long as an existing goal can carry the behavior.

## Stage 0: measure and make fair

Without a "before" figure nobody can tell whether the bots got smarter.

### 0.1 Decision quality in the playtest report

New group `decisionQuality` per bot, profile and run (`tools/playtest/metrics.ts`, `collector.ts`,
`aggregator.ts`, `report-schema.ts`, `console-summary.ts`):

| Metric                   | Meaning                                                                        |
| ------------------------ | ------------------------------------------------------------------------------ |
| `idleMinerShare`         | Docked miners / all miners, while a storable deposit is visible                |
| `solvableBottleneckMs`   | Time with a full hangar or storage while its upgrade is affordable             |
| `discardedShare`         | Discarded / mined resources (both exist already)                               |
| `savingShare`            | Share of decisions that only saved or waited                                   |
| `raidNetValue`           | Weighted loot minus weighted cost of own losses, per attack and in total       |
| `attackReactionMs`       | Time from being attacked to the next defense upgrade or warship                |
| `repeatRaidsOnSameOwner` | Attacks of one bot on the same owner within 24 h                               |
| `profileSpread`          | Difference between profiles in fleet mix, research and attacks (run level)     |
| `depositsLeftShare`      | Resources left within 6,000 of each station compared with the start of the run |

### 0.2 Baseline

- `scripts/run-playtest-baseline.mjs` runs its seeds side by side; each has its own Compose project.
- `node scripts/compare-playtests.mjs before=a.json,b.json after=c.json,d.json` prints the metrics of
  two groups of reports next to each other, for all bots and per profile (`profileSpread`).
- Run the unchanged bots over the three baseline seeds and enter the figures under
  [Results](#results).

### 0.3 Remove the hidden knowledge

`strikeAttackTarget` uses `state.blockedRaidOwners` (learned from rejections) instead of
`protectedOwnerIds`, which remains for diagnostics only.

**Tests:** aggregator cases for each metric; one `goal-driven` case in which a protected but never
attacked owner changes no decision.

**Done when:** the baseline is recorded and no generator or step reads `conflictDiagnostics`.

## Stage 1: economy

### 1.1 Payback calculation

New pure module `goals/investment.ts`:

- `marginalIncome(state, station, spacecraftKey, amount)`: weighted, **storable** yield per hour of
  additional miners on the best visible deposits. Uses `calculateMiningCycle` with the real group
  size and research modifiers.
- `investmentOptions(state, station)`: every option as `{ steps, cost, gainPerHour, paybackHours }`:
  - a batch of Moles or Titans that fits the free crew;
  - a Hangar level plus the batch that fills it;
  - a Warehouse level, valued by the yield that is discarded today or by a worthwhile cost above the
    current capacity;
  - a Shipyard level when it unlocks the Titan.
- An option needs reachable resources (1.3) and a payback within the horizon of the profile (start
  value 24 h, varied in 4.1).

Sample values at 315 units/h per Mole: Hangar 2 with eight Moles pays back in about 0.9 h, Hangar 10
in about 2.7 h. Today's stop at three Moles is therefore far too early.

### 1.2 `increase_income` and `increase_capacity` follow the payback

- `generateIncreaseIncomeCandidate` takes the option with the shortest payback; `baseNeed` falls with
  the payback time instead of the number of Moles. Without an option the goal is complete.
- `stepIncreaseIncome` executes the next step of this option through `stepTowardSpacecraft` and
  `stepTowardBuildingLevel`.
- `nextIncomeCosts` returns the costs of the same option, so that scanner and resource checks follow
  the real plan.
- `increase_capacity` keeps acute cases: full storage, missing visible resources, contact search.

### 1.3 Every needed resource counts as reachable

- `canAcquireCosts` also accepts a busy miner that may be recalled, for every resource with a visible
  deposit, not only for base resources.
- `starvedResource` becomes "resource the bot needs": first a starved base resource as today, then
  one the current goal lacks and no miner supplies.
- Against ping-pong: one recall at a time per station, and never the only supplier of another
  starved or needed resource.

### 1.4 Groups and batches

- `selectBestAsteroid` rates the actual group size. `checkUrgentMaintenance` and
  `assignMinerTowardCosts` send as many miners as the deposit and storage can use; the rest goes to
  the next deposit in the following decision.
- `stepTowardSpacecraft` orders as many ships as money, crew and the chosen option allow. Settler,
  Courier and Collector stay at one.
- `recall_miner` gets an optional `amount`; the service already supports it.
- `bot-system.md` still describes a free miner held back for expeditions. The code no longer does
  this, because drone and Settler do that work; the document is corrected with this slice.

**Tests** (`goal-driven.test.ts`, `bot.behavior.test.ts`): the stuck live state as an artificial
fixture leads to Hangar or Kyber; Hangar before Moles when crew is full; no investment when deposits
or storage are exhausted; group size for a small and a large deposit; no recall loop over several
ticks; batch costs are debited exactly once.

**Done when**, compared with the baseline: `idleMinerShare` below 10 %, `solvableBottleneckMs`
halved, `discardedShare` not higher, and every bot older than 24 h that sees Kyber has mined it once
it needs it.

## Stage 2: development

### 2.1 Beginner missions run alongside

- Affordable missions, or those affordable within one hour at the current income, keep their
  priority.
- Others compete normally: `baseNeed` from the weighted reward against the time still needed.
- The economy thus grows first and the mission is done sooner than by pure saving.

### 2.2 Do something useful while saving

- If the step of the active goal returns `saving` or `waiting`, `chooseGoalStep` may return one
  **side step** from another candidate. The active goal stays.
- Allowed only if the costs of the active goal remain covered as far as they already are, or if the
  side step pays back before the goal becomes affordable.
- This also uses free construction, shipyard and research slots. Since bots only look in now and then
  (4.2), they also fill the queues players use once nothing is left to start.

### 2.3 Research by benefit

- **Economic research:** difference of `researchModifiers` before and after, applied to the own
  fleet, gives a payback time like 1.1.
- **Unlocks:** inherit the value of the goal they block (`unlockNeeds`).
- **Combat and scanner research:** keeps the lane weight of the profile, raised after an attack.

### 2.4 Expeditions with a purpose

The drone price doubles with every launch. A bot explores only if it lacks a suitable free slot,
visible resources or contacts, and if the price stays below a few hours of income (start value 4 h).

**Tests:** an expensive mission does not stop Moles; a cheap one still comes first; a side step never
delays the active goal; research with a larger yield wins; no expedition at an excessive price or
with a known free slot.

**Done when:** `savingShare` falls clearly, no beginner mission is active for more than 12 h without
other progress, and the second station stays within the target of the
[design compass](./design-compass.md).

## Stage 3: combat

### 3.1 Attack only when it pays

- Preselection as today by visibility, cooldown and `estimateDefenseScore`. For at most three targets
  the bot then asks `getAttackForecast`, the same forecast a player sees. The forecasts are loaded
  before the goals are scored, so candidate generation stays a pure function of the state.
- **Value of a raid** = lower end of the loot range − cost of the expected losses. It flies at win
  chance `high` and a positive value; the warlord also at `medium` if the value is clearly positive.
- **Fleet:** every fighter above the reserve, mixed types included. A larger wave loses fewer ships
  against the same defense and carries more home, so the smallest safe group was the worst choice.
- **Worth it:** measured by the fleet, not by the income: losses deducted, the loot must pay for the
  ships sent within 20 flights for a warlord and 6 for everyone else. Measured in hours of income, as
  first built, raids stopped for good once a bot had a strong economy.
- **Fleet size:** wealth is an hour of income and a fifth of the stock; a warlord keeps warships worth
  all of it, everyone else a quarter, limited by the crew the miners leave free. At least three ships
  fly.
- **Expected defense:** the forecast names only the station defense. The bot adds the fighters that visible
  traffic and Hangar hint at, its own defense research and one quick order of ten Merlins; battle
  reports of the last 72 h only raise that. Without the Hangar the estimate ended at 40 fighters while
  large stations held over 100, and targets raided before had rearmed to 3–20 times the strength in
  the report: most raids won and still lost more than they gained.
- **Losses:** no raid that is expected to cost more than half of the fleet.
- `stepRaid` checks the forecast of the final fleet again right before launch.
- `estimateLootValue` by `scaleTier` is removed. Outside the scanner there is no loot forecast, so
  there is no raid there, only retaliation.

### 3.2 React to an incoming attack

`state.combatReports` already contains attacks with `side: 'defender'` and `status: 'traveling'`. As
long as one is on its way, the bot:

1. launches no own attack from that station;
2. builds defense or warships that finish **before** arrival;
3. otherwise invests stock above the protected amount, so there is less to take;
4. answers once per attack, with at most ten ships, so that players can still raid it.

It uses only what the report shows a player; the fleet stays unknown without Signature Analysis.

### 3.3 Learn from a raid

- For 24 h after an attack the defense target follows the strength seen in the report instead of the
  fixed `TARGET_DEFENSE_SCORE`.
- Lost warships are replaced in batches of up to five.
- Retaliation may cost something, but only up to a limit per profile, and only at win chance `high`.

### 3.4 Fair towards weaker owners

- After a won raid a bot leaves the same owner alone for 24 h (today 6 h).
- It starts no fight with a player at all; it only strikes back. Decided by the owner on 2027-01-02:
  bots are targets for players, not the other way round.
- It raids no bot with less than half of its Influence. Retaliation is exempt. The visible tier was
  not enough: it ends at 37 building levels, which an active player passes within two days.
- Attack protection keeps applying on the server.

These limits are voluntary restraint: they only use public data and give the bot no advantage.

**Tests** (`conflict-intel.test.ts`, `bot-conflict.scenario.test.ts`): no raid on an empty station;
larger fleet for larger loot; no launch during an incoming attack; investment of exposed stock;
defense after a raid; second raid only after 24 h; a far smaller owner is left alone but may be retaliated
against; same forecast for bot and player.

**Done when:** at least 80 % of raids have a positive `raidNetValue`, the total is positive, attacks
have not disappeared (every warlord with a worthwhile target attacks), and `attackReactionMs` stays
below 2 h.

## Stage 4: character

### 4.1 Recognizable profiles

`PROFILE_PARAMS` gets the levers from stages 1–3. Start values:

| Profile       | Payback horizon | Recognizable by                                   |
| ------------- | --------------- | ------------------------------------------------- |
| Industrialist | 36 h            | largest mining fleet, solid defense, rare raids   |
| Pioneer       | 24 h            | early colonies, expeditions, Couriers             |
| Technocrat    | 24 h            | research slots always busy, few but modern ships  |
| Warlord       | 12 h            | early warships, scanner, regular worthwhile raids |

Small fixed deviations per bot (±15 % on horizon, miner crew share and required raid profit) come from the
hash of the user id, so that two bots of one profile are not twins.

Every bot also has a strength, weak, even or strong (40/40/20 %), which caps the payback horizon of its
miners and the pace of its colonies. Decided by the owner on 2027-01-02, after bots without it reached
about three times the Influence of active players in 72 h.

### 4.2 Visits instead of playing around the clock

Being there all day was the largest advantage of the bots. After 15 game hours the limits of 4.1 alone
had made no difference yet. Decided by the owner on 2027-01-02, replacing the earlier decision against
rest times: a bot looks in for 15 minutes every 4 h (weak), 2 h (even) or 30 min (strong) and fills
its queues before it leaves. The decisions themselves stay equally good.

### 4.3 Later, each with its own plan

Warp for bots, own bot alliances and how many bots there are:
[bot-population-plan.md](./bot-population-plan.md). Bots in the Orion Relay have no plan yet.

**Tests:** traits are stable and stay within ±15 %; same seed gives the same run.

**Done when:** the profile of a bot can be told from its fleet, research and attacks in the 72 h
report (`profileSpread`), and no profile falls below half of the average influence.

## Verification per slice

1. Write the failing test, build the slice, run the affected unit or integration test.
2. `npm run check`.
3. `npm run playtest:smoke`.

At the end of each stage also `npm run verify` and the three baseline seeds over 72 h; results go to
the table below. Stages 1 and 3 additionally run one seed over seven days because of the deposits.

**Plausibility check with live copies:** restore the anonymized copy into a throwaway database, let
the clock run on for 24 h and read the decisions of the stuck bots. No names or raw data enter the
repository.

## Risks

| Risk                                              | Countermeasure                                                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Strong bots empty the deposits of their neighbors | Watch `depositsLeftShare`. If needed, shorten the horizon or rate deposits near foreign stations lower                          |
| Bots overwhelm beginners                          | Strengths from 4.1 and restraint from 3.4. Stage 1 is not released without 3.4 if the baseline shows more raids on weak targets |
| Recalls or side steps make the bot flip-flop      | Hysteresis and commitment stay; `goal_churn` must not rise                                                                      |
| More computation per tick (20 bots at most)       | At most three forecasts per decision; compare `ticksPerSecond` with the baseline                                                |
| Start values are wrong                            | They are constants in one place and are set by the playtest, not by feeling                                                     |
| Live bots hold an old goal                        | `targetRef` stays compatible; an unknown target completes the goal as today                                                     |

## Order and delivery

| Step | Content                         | Depends on |
| ---- | ------------------------------- | ---------- |
| 1    | Stage 0: metrics, baseline, 0.3 | –          |
| 2    | Stage 1: 1.1 → 1.3 → 1.4 → 1.2  | Stage 0    |
| 3    | Stage 2: 2.1 → 2.2 → 2.3 → 2.4  | Stage 1    |
| 4    | Stage 3: 3.4 → 3.1 → 3.2 → 3.3  | Stage 1    |
| 5    | Stage 4: 4.1                    | Stages 2–3 |

One commit per slice and one pull request per stage. Commit, push, merge and deploy only with the
owner's approval.

## Decisions for the owner

Each has a default, so stage 0 and 1 can start without an answer.

| Question                                          | Needed before | Default                                                  |
| ------------------------------------------------- | ------------- | -------------------------------------------------------- |
| How strongly do bots hold back (3.4)?             | Stage 3       | 24 h pause per owner, no target below half the Influence |
| Do bots rest?                                     | –             | Decided: short visits at any hour, queues filled (4.2)   |
| Are smarter bots released stage by stage or once? | Stage 1 merge | Stage by stage, raids watched in the baseline            |

## Results

One finished 72 h world (28 bots) with stages 1–3, **before** strengths, visits and the player rule:

| Median or total                 | Old bots | New bots |
| ------------------------------- | -------: | -------: |
| Raids that pay                  |     71 % |     86 % |
| Net value of all raids          |  −23,606 | +218,449 |
| Reaction to an attack           |    4.0 h |    0.7 h |
| First colony                    |     67 h |     21 h |
| Idle miners                     |    0.1 % |    3.3 % |
| Discarded resources             |    0.3 % |    5.4 % |
| Duration of solvable bottleneck |      2 h |     12 h |

Their median Influence was 12,224, against roughly 4,000–5,000 projected for the active live players, hence 4.1, 4.2 and the
rule in 3.4. The current values have not been measured in a full run yet. Open for that run: whether
weak and even bots are worth raiding for a player, and how much more stands idle or is discarded
between visits. The reaction target of 2 h no longer fits weak bots.
