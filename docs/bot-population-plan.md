# Implementation plan: bot population, warp and bot alliances

Status: proposal of 2027-01-02, revised the same day after the owner's answers and approved for building. Continues
[bot-intelligence-plan.md](./bot-intelligence-plan.md) on `feat/smarter-bots`. The rules in
[bot-system.md](./bot-system.md) stay in force; each stage updates that document.

## Goal

**Every active player has several bots in reach, most of them worth raiding, a few worth fearing.**
The operator controls how many there are and how strong they are, without a deploy.

- Bots are targets first. They never start a fight with a player; that rule stays.
- They use the same services, costs, times and visibility as players. This plan gives no bot a head
  start, free ships or free resources beyond the normal starting equipment.
- **Not part of it:** NPC pirate stations (rejected), bots in the Orion Relay, bots that talk.

## What is true today

| Question                  | Answer                                                                                                                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Do bots warp?             | No. No intent passes `warp` (`known-limit` in `bot/intent.ts`). They may still pay for Warp Drive, because research rates it like any other capability, and then never use it                       |
| Do bots found alliances?  | No. `lockFreePlayer` in `alliance.ts` rejects bots, decision C of the [alliance plan](./alliance-plan.md)                                                                                           |
| How do bots get in?       | Only when a player founds the first station: 1 or 2, in the same sector, fixed by world seed and player (`provision.ts`). Nobody adds one later, and a destroyed bot is never replaced              |
| How strong are they?      | Rolled from the user id: 40 % weak, 40 % even, 20 % strong. Independent of where the bot stands, and no one can change it. The effect of the strengths together with the visits is not measured yet |
| What can the operator do? | See the list of bots; rename and move their stations. Not add, remove or adjust a bot                                                                                                               |

## Stage 1: strength

### 1.1 Stored instead of rolled

- New column `bot_controllers.strength` (`weak`, `even`, `strong`), not null, default `weak`. Live bots
  have no strength yet, so they become `weak`; the operator can change that.
- `strengthForUser` goes away. `nextDecisionAt`, the goal loader and the playtest report read the column.
- A changed strength applies from the next decision. Nothing is taken from the bot.

### 1.2 Mix: 60 / 30 / 10

| Strength | Share now | Share new | Meant to be                                   | Influence against an active player of the same age |
| -------- | --------- | --------- | --------------------------------------------- | -------------------------------------------------- |
| Weak     | 40 %      | **60 %**  | the everyday target                           | 25–50 %                                            |
| Even     | 40 %      | **30 %**  | a target that needs scouting and a real fleet | 50–90 %                                            |
| Strong   | 20 %      | **10 %**  | the rare opponent, never out of reach         | 100–150 %                                          |

The last column is the target for tuning `STRENGTH_PARAMS`, not a cap in the game: no rule reads the
Influence of players to slow a bot down.

**If the measurement shows too large fleets** on weak and even bots, the strength also limits
`fleetShare` and the Hangar level relative to the Dock. This is likely: with a Hangar of their own,
warships no longer compete with miners for crew.

**Tests:** a changed strength changes the visits and the payback limit; the share of the mix holds over
many bots.

## Stage 2: placement and timed arrival

### 2.1 Arrival over time

**A new bot arrives every 12 hours, whether or not any are missing** (decided). That is 14 per week.

- New table `bot_settings` with one row: `enabled`, `interval_minutes`, `near_players_share`, `max_bots`, the
  three shares of the mix, `arrivals` (how many so far) and `next_arrival_at`.

  | Setting               | Start value | Allowed |
  | --------------------- | ----------- | ------- |
  | Enabled               | on          |         |
  | Interval              | 12 h        | 1–168 h |
  | Arrivals near players | 75 %        | 0–100 % |
  | Bots at most          | 100         | 0–500   |

- The upper limit protects the server and is no target. At this pace it is reached after about six weeks.
- `runBotArrivalTick` runs in the world tick, claims the due time with one conditional update and then settles
  **one** bot.
- **Restart-safe:** the claim comes first, so no arrival happens twice. If the process stops between claim and
  founding, that one arrival is lost. After a long downtime one bot arrives, not ten.
- Arriving one by one has a welcome effect: bots differ in age, so old ones are richer than new ones.
- **Destroyed bots** are not replaced separately, the next arrivals do that. A bot without a station or a settler on its
  way leaves its alliance and its controller is deleted, otherwise it would go on deciding forever.

**Start with a group:** the timer alone would take a week to fill the map. At the release the operator adds **12 bots at once** with the
button from 3.2.

### 2.2 Where a bot settles

`bot/placement.ts`, a pure function on slots, stations and settings:

1. **Allowed slots:** free, and at least **2 free slots stay in every sector** for players (decided). Bots never open a
   sector.
2. **Three of four arrivals go near players.** Each allowed slot gets a weight: the more stations of active players
   within 8,000 and the closer they are, the higher. Groups of players therefore attract most bots. Bots already within
   4,000 lower the weight, so that they do not pile up in one place.
3. **One of four arrivals goes anywhere** on the map. So there is something to find far away as well.
4. **Active** means seen within the last 7 days. An admin account with a station counts as a player. Without an active player
   every arrival goes anywhere.
5. **Strength:** the one that lags furthest behind the mix. No strong bot settles within 6,000 of a player in the first
   3 days.
6. **No allowed slot:** no bot, and the admin panel says so.

The draw uses the world seed and the number of the arrival, so a test world gives the same result every time.

**The rule of the 2 free slots also applies to colonies of bots.** Otherwise their settlers would take exactly the slots the
arrivals leave. `freeSlotIn` and the choice of sector in `goals/expansion.ts` skip such sectors. Players may use every slot.

**Checked on an anonymized copy of the live map** (400 simulated runs outside the game, without colonies of bots). Bots within 6,000
of a player station, 38 minutes one way for a Merlin:

| Point in time           | New bots | Median | Least |
| ----------------------- | -------- | ------ | ----- |
| Release, with the group | 12       | 4      | 0     |
| One week later          | 26       | 6      | 2     |
| Two weeks later         | 40       | 7      | 4     |

With 2 slots kept free in every sector that map has room for 216 more stations.

### 2.3 New players

Founding the first station settles **two** bots at once (today 1 or 2): a weak one and one by the mix, both within 6,000 and by the
rules above. `botCountForPlayer` goes away. The accounts keep their key made of player and number, so a second run adds nothing.

**Tests:** two free slots stay, also with colonies of bots; no sector opened; groups of players attract more; inactive players do not; same seed
gives the same slot; two parallel ticks settle one bot; founding twice brings two bots, not four.

## Stage 3: admin panel

On the existing page **World & bots → Bots**, which already shows every bot with goal and last action.

### 3.1 Arrivals

A block above the list: switch, interval, share near players, upper limit and mix, with one Save button. Next to
it the state in words: "26 of at most 100 bots. Next arrival in 5 h." and, if it applies, "No free slot left". Below it
how many bots each player station has within 6,000, so the operator sees who has too few.

Lowering a value removes nobody; it only stops new arrivals.

### 3.2 Add bots now

Button **Add bots**: number (1–20), strength (automatic or fixed), profile (random or fixed), place (near players,
anywhere, or a chosen free slot with the picker of "Move station"). A chosen slot allows one bot and may use the last free one. The upper
limit applies here as well.

The window names the consequence: **a new bot has 24 h of attack protection like every newcomer** and starts from zero, so it
is a target from the next day on.

### 3.3 Actions per bot

| Action              | What happens                                                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Change strength** | Applies from the next decision                                                                                                     |
| **Change profile**  | Applies from the next decision; learned weights start again                                                                        |
| **Remove bot**      | All its stations disappear and free their slots, foreign fleets there fly home. Refused while an attack on or from it is under way |
| Rename, move        | Exists on `main`, linked from the row                                                                                              |

- **Remove** reuses what deleting an account does: the steps of `deleteAccount` after the password check move
  into one shared function in `account/`. There is no second path for removing stations.
- The timer goes on regardless; the window says so and how to prevent it: a longer interval or the switch.
- The list gets a column and a filter for the strength.

### 3.4 Log and rights

Every action, and every change of the settings with old and new value, goes into `admin_actions` in the same
transaction. Two details:

- The entry of a removed bot must survive. Deleting an account also deletes its admin entries, so removal writes its
  entry afterwards and stores the old name in it.
- Changed settings concern no account; `user_id` is already nullable. A new nullable column `change` (jsonb)
  holds old and new value.

Routes, all behind `authenticateAdmin`: `GET` and `PUT /admin/world/bots/settings`, `POST /admin/world/bots`,
`POST /admin/world/bots/:id/actions`.

**Left out:** pausing single bots. Removing or weakening covers the cases so far.

**Tests:** players are refused as on the other admin routes; limits are checked on the server; removal frees the slots, keeps
foreign ships and combat reports, and is refused during an attack; each action leaves one entry.

## Stage 4: warp like a player

Decided: bots use warp fully, for every kind of flight a player can warp. `BotIntent` gets `warp?: boolean` for mining, attack,
support, settler, expedition and transport. Everywhere the same two conditions hold: Warp Drive is researched, and the
Hydrogenium saved for the goal stays untouched.

| Flight              | The bot warps if                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Mining**          | the extra yield per hour is worth more than the fuel per hour, and the Hydrogenium income plus stock lasts until the next visit |
| Raid                | the raid still pays with the fuel deducted, and brings more per hour of the fleet than without warp                             |
| Retaliation         | loss and fuel together stay within what it may cost (`retaliationLossHours`)                                                    |
| Support for an ally | always when the fuel is there; often it is the only way to arrive in time. As for players only the way out warps                |
| Settler, drone      | the normal flight takes at least 15 minutes (`WARP.AUTO_MINUTES`, where the dialogs tick it for players)                        |
| Transport           | like settlers, or earlier if the target station is waiting for the cargo                                                        |

**Mining, calculated** with the rules of the game (one Mole, no cargo research, fuel counted like ore):

| Distance to the asteroid | Without warp | With warp | Fuel   | Left over |
| ------------------------ | ------------ | --------- | ------ | --------- |
| 1,000                    | 209 / h      | 310 / h   | 37 / h | +31 %     |
| 2,000                    | 126 / h      | 209 / h   | 50 / h | +26 %     |
| 3,000                    | 91 / h       | 157 / h   | 57 / h | +11 %     |
| 4,000                    | 71 / h       | 126 / h   | 61 / h | −7 %      |

Cargo research and Titans move the limit further out. The bot calculates this per group with its own weights for resources.

- **Groups already mining** keep flying without warp, because warp is chosen at departure. After the research the bot recalls one
  such group per station and decision and sends it again with warp, if that pays.
- The value of a further miner and of Warp Drive itself is calculated with warp. Research therefore gets a payback time like the other
  income research, instead of being bought for nothing as today.
- If Hydrogenium runs out, the service flies the next rounds without warp, as for players.

**Consequence:** mining with warp makes all bots richer, also the weak ones. Their strength is therefore tuned only
after this stage (stage 6).

**Tests:** warps at 1,000 and not at 6,000 with the same Mole; never touches savings; same fuel as for a player; a group
switches to warp after the research and only once.

## Stage 5: bot alliances

### 5.1 Who with whom

Decided: bots form alliances among themselves. Not all in the same one, and not each its own. They stay among themselves.

| Question                     | Rule                                                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who joins?                   | Every bot older than 24 h, of any strength                                                                                                                            |
| How do they find each other? | By distance: home stations within 12,000. The nearest bot alliance with room comes first                                                                              |
| How large?                   | 3 to **6** members (players: up to 20), at most **one strong** bot per alliance. So no block arises that a single player cannot touch                                 |
| Who founds?                  | A bot without an alliance in reach that has at least two other free bots in reach. So nobody founds one alone; remote bots stay alone                                 |
| Can they mix with players?   | No. No joining, no application and no invitation in either direction                                                                                                  |
| War with players?            | **Yes** (decided). An alliance of players declares war on a bot alliance as on any other. Bots never declare one themselves. Pacts stay impossible in both directions |
| Can one tell them apart?     | Yes, a "Bots" mark in the alliance list, on the alliance page and in the ranking                                                                                      |

**What war means for the bots:** the players have asked for the fight, so for the members of that alliance the rule "never start a
fight with a player" is off while the war lasts. The other rules of fairness stay: nobody below half of the bot's Influence, no second
raid within 24 hours after a won one, attack protection as always. The players end the war after 48 hours at the earliest, like every war.
Bots never end one.

### 5.2 Help according to their level

If a member is attacked, the others send warships to its station, through the same support flights as players. An ally sees
the same as a player in an alliance: that an attack is coming, where and when, not who or how many.

| Strength | Sends at most of its free warships | Notices an attack             |
| -------- | ---------------------------------- | ----------------------------- |
| Weak     | 10 %                               | rarely, it looks in every 4 h |
| Even     | 30 %                               | sometimes, every 2 h          |
| Strong   | 60 %                               | mostly, every 30 min          |

- **Free** are the ships above the reserve the profile keeps at home. While its own station is under attack a bot sends nothing.
- It flies only if the fleet **arrives before the attack**, with warp if possible. Each bot answers an attack once.
- When no further attack is on its way, the bot calls the fleet home at its next visit.
- **Against bots and players alike**, but only as defense. Helpers do not strike back: a bot that was not attacked itself never attacks a
  player. Otherwise one raid would bring six enemies.
- **This opens a chance for players:** whoever helps has fewer ships at home during that time.

### 5.3 How

- The check in `lockFreePlayer` changes from "no bots" to "same kind as the founder". The kind follows from the founder's
  role, so there is no new column. Invitations, applications, pacts and the admin action "add player" use the same check.
- Founding, applying and accepting go through the services of the players. An application is accepted at the
  founder's next visit. This is a side step during a visit, not a goal of its own.
- New intents `start_support` and `recall_support`, which call `startSupport` and `recallGarrison`. Helping comes directly after the defense of the
  own station and before the active goal.
- Names and tags come from a fixed list; taken ones are skipped.
- A bot must not plan raids on members. The attack service refuses them already, but the bot would waste its decision.
- Members share combat reports. Cooldown, fear of an attacker and retaliation must go on counting only the bot's own battles.

**Tests:** the seventh member and the second strong one are refused; player and bot never share an alliance or a pact, by any route; war makes its members targets and its end stops that;
each strength sends its share; no flight that would arrive too late; the fleet comes home; helpers do not retaliate; no raid plan
against a member; removing the founder passes the role on.

### 5.4 Ranking

The ranking gets a filter **All, Players, Bots** for both lists, players and alliances. The ranks are counted within the filter, so "Players"
shows who leads among players. The server filters before it cuts the list, otherwise 20 bots could fill the page. The own entry keeps its rank
within the filter; under "Bots" there is none.

## Stage 6: together with Dock, Hangar and bombers

Decided on 2027-01-02: Dock, Hangar, cargo, bomber targets and the smarter bots go live **as one feature**. Therefore:

1. Before stage 1: bring `feat/smarter-bots` up to date with `main`. A trial merge shows no conflicts.
2. After stage 5: join it with `feat/dock-hangar`, once the bombers there are done. A trial merge shows three files with
   conflicts: `goals/shared.ts`, `goal-driven.test.ts` and `bot-system.md`. The bots then plan with two crew pools.
3. Migrations take the next free number at that merge; `feat/dock-hangar` already uses 0064.
4. One measuring run for everything (three worlds, 72 game hours, about two hours), then tune `STRENGTH_PARAMS`.

**The run must show:**

| Measure                                                                        | Target                                               |
| ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Influence per strength against an active player of the same age                | table in 1.2                                         |
| Weak bots whose raid pays for a typical player fleet after 48 h, help included | at least 70 %                                        |
| Strong bots that beat the same fleet                                           | at least 70 %                                        |
| Bots within 6,000 of a player station after 72 h                               | median at least 4                                    |
| Free slots per sector after arrivals and colonies of bots                      | at least 2                                           |
| Attacks on members of bot alliances where help arrives in time                 | reported per strength, more for strong than for weak |
| Share of flights with warp once it is researched                               | reported per kind of flight                          |
| Attacks of bots on players without an attack or a war before                   | 0                                                    |

The second and third measure are new in `compare-playtests.mjs`; synthetic players are run by bots and count as bots,
so the report compares against a fixed player fleet instead.

The run settles the group of 12 at the start. Afterwards a trial with a fresh anonymized copy of the live world: where would which bot
settle, and when.

## Risks

| Risk                                                    | Countermeasure                                                                                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Bots take the slots friends want to settle on           | Two free slots per sector stay; the operator can move or remove a bot                                                                         |
| More bots empty the deposits around a player            | Watch `depositsLeftShare`; lengthen the interval or send fewer near players                                                                   |
| New bots are too small to be worth a raid for days      | Measured after 24 and 48 h. Only if that fails: discuss a head start, because it breaks "same costs"                                          |
| Bots with colonies spread further than the settings say | Their colonies leave 2 slots free per sector too; the panel shows bots in reach per player station                                            |
| Alliances turn weak bots into fortresses                | They help only if present and in time; the shares are constants and are tuned in stage 6                                                      |
| Warp makes weak bots too rich                           | Tuned in stage 6 through visits and payback limit, not by forbidding warp                                                                     |
| The server gets slower                                  | A weak bot is awake about 6 % of the time. Test worlds had about 30 bots each, so a world with 100 gets its own load check before the release |

## Order

| Step | Content                        | Usable on its own           |
| ---- | ------------------------------ | --------------------------- |
| 1    | Update from `main`, stage 1    | yes                         |
| 2    | Stage 2: placement and arrival | yes, answers "too few bots" |
| 3    | Stage 3: admin panel           | yes                         |
| 4    | Stage 4: warp                  | yes                         |
| 5    | Stage 5: bot alliances         | yes                         |
| 6    | Stage 6: merge, run, tuning    | release                     |

One commit per stage, each with `npm run check` and the affected tests; `npm run verify` and the run at stage 6. Push, pull
request, merge and deploy only with the owner's approval.

## Decisions for the owner

Decided on 2027-01-02: one bot every 12 h without a condition, preferably near groups of players; 2 free slots per sector; full use of warp; alliances
only among bots, with help for attacked members according to their level; war between players and bot alliances; 12 bots at the release, at most 100.

| Still open         | Default                                         |
| ------------------ | ----------------------------------------------- |
| Mix                | 60 % weak, 30 % even, 10 % strong               |
| Near players       | 75 % of the arrivals                            |
| Size of alliances  | 3 to 6, at most one strong bot                  |
| Share sent as help | 10 % weak, 30 % even, 60 % strong, defense only |
