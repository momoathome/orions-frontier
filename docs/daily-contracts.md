# Spec: daily contracts from the Orion Relay

Status: playable since 2027-01-01, with all kinds except salvage and with ships as a reward. Not built yet: salvage
contracts, contracts for bots and the figures in the admin panel. `/admin/contracts` shows what the Relay would offer
each player now. All numbers are starting values for a playtest.

## Goal

A daily reason to run the station differently from yesterday. The Relay sees what a player neglects and pays with what
they lack. A contract that is fulfilled by simply playing on is not offered.

## Decided

- The contracts come from the **Orion Relay**. In the game they are called contracts, never quests.
- Every player gets **five offers a day of their own and accepts up to three**.
- The kinds vary from day to day; two mining contracts on one day are fine.
- Targets are tailored to the player and require a change.
- Contracts are not equal, so their rewards are not either. A building far behind the others takes several levels, not one.
- Rewards are tailored too: what is missing right now, or resources for open research. Ships are possible.
- All contracts of a day together stay around a sixth of a day's income
  ([design compass](./design-compass.md#active-players)). In the trial the three best offers of a day pay 4.2 hours of
  income in the middle, 7.5 at most.

Everything below is the proposal that fills this frame.

## Story

The Relay is an ancient automatic transmitter from the time when a consortium wanted to open up the Frontier. The
consortium has disappeared, the Relay keeps posting contracts and pays from depots nobody has ever found. A machine as
the client explains why everyone is paid by the same rules and why it does not care who fights whom.

> **Orion Relay · Carbon shortage**
> “Carbon share of this station: 33%. Recommended: 50%. The recommendation is 212 years old. Deliver anyway.”
>
> **Target:** 90,000 Carbon in 24 hours (at your current pace: 60,000)
> **Reward:** 15,000 Hydrogenium

The line **“at your current pace”** is part of every mining contract. It shows how much has to change and whether that is
worth it.

## Flow

1. **Offer.** A contract day begins at 04:00 UTC. The five offers of the day stand on the contract board and can be
   accepted until the next one begins. Nobody has to fly anywhere for them.
2. **Accept.** Up to three per contract day. From then on mining and ships count; what was started before and finishes
   afterwards does too. For upgrades and research the level counts that is reached, also if part of the way was done
   between the offer and accepting.
3. **Deadline.** 24 hours from acceptance. Upgrades and research get 24 hours plus the duration of all levels asked for.
4. **Collect.** A fulfilled contract can be collected for 7 days after its deadline.
5. **Expiry.** An unfulfilled contract disappears without a penalty and without a partial reward.

A deadline of 24–48 hours, as in the old draft, does not work: at 2,500 Carbon per hour, 90,000 are done after 36 hours
without any change.

Further rules:

- Contracts still running from yesterday do not use up today's three.
- Never two running contracts for the same target, for example the same resource or the same building, also if only one of
  several bundled upgrades is shared. Such an offer is
  locked until the older contract has ended.
- A contract can be returned at any time. Its place for the day stays used.
- No streaks, no weekly bonus, no rerolling, no warning symbol for new offers.

**Unlock:** chapter 1 of the beginner missions claimed, or the account is older than 24 hours.

## Effort: one measure for all contracts

Mining 90,000 Carbon and upgrading the weakest defense by one level are not worth the same. At 7,500 per hour, the first
diverts about 4 hours of mining and the second less than half an hour. So every contract is measured in **effort: the hours
of the player's own income that it diverts.**

- **Income** is the total mining rate of the player over the last 72 hours, or over the last 6 hours if that is higher. A
  player who doubles their miners would otherwise fulfil contracts by simply playing on. It is at least the value for
  their influence, so players who live from raiding are not rated too low.
- **Mining:** the amount beyond the current pace, divided by the income.
- **Building, research, defense, shipyard:** the cost, divided by the income.
- **Salvage:** the amount, divided by the income.
- Kyber and Astatine count ten times in income, costs and amounts.

| Influence      | under 300 | from 300 | from 1,000 | from 3,000 | from 10,000 |
| -------------- | --------- | -------- | ---------- | ---------- | ----------- |
| Minimum income | 1,000     | 1,500    | 1,750      | 2,500      | 3,500       |

The five steps are the hourly incomes measured in the bot playtests; the upper two rest on hardly any data.

**The Relay only offers contracts between 1 and 6 hours of effort.** What is smaller is bundled into more levels or a larger
number, what is larger is not offered.

### Bundled levels

Running and queued upgrades and research count as done, or a contract would pay for what is already ordered.

A building or defense at or below the station's middle building can be asked for. It gets as many levels as it takes to
reach 2 hours of effort, but at most one level more than the middle building. If it stays below 1 hour, it is not offered.
The further behind it is, the likelier it is drawn. Research is bundled the same way up to its highest open level.

Buildings that would each stay below 1 hour are asked for **together**, and so are defenses: as many as needed, the weakest
first, all up to one common level. Only if that is still below 1 hour does the level rise further, up to three above the
middle building. The contract names each of them.

| Player                         | Contract            | Effort | Reward          |
| ------------------------------ | ------------------- | ------ | --------------- |
| 1,000/h, others at level 3     | Scanner from 1 to 4 | 2.2 h  | 1,100           |
| 2,000/h, others at level 8     | Scanner from 1 to 6 | 3.2 h  | 3,200           |
| 2,000/h, others at level 8     | Armor from 1 to 7   | 2.1 h  | 2,100           |
| 7,500/h, others at level 8     | Scanner from 1 to 8 | 2.1 h  | 8,000           |
| 7,500/h, everything at level 8 | Core from 8 to 9    | 4.7 h  | 17,800          |
| 7,500/h, everything at level 8 | Armor from 8 to 9   | 0.4 h  | only together   |
| 2,000/h, everything at level 8 | Core from 8 to 9    | 17.7 h | none, too large |

## Kinds of contract

| Kind         | The Relay asks for                                                | Offered if                                        |
| ------------ | ----------------------------------------------------------------- | ------------------------------------------------- |
| **Mining**   | an amount of a resource the player mines little of                | see [mining targets](#mining-targets)             |
| **Building** | the next levels of the building that lags furthest behind         | their requirements are met                        |
| **Research** | the next levels in a branch the player neglects                   | their requirements are met                        |
| **Defense**  | the next levels of a weak defense, or of several together         | their requirements are met                        |
| **Shipyard** | up to 50 of one miner or warship, whichever the fleet is short of | buildable, and the hangar has room                |
| **Salvage**  | an amount from wrecks or debris                                   | a Salvager is available and a known target exists |

Upgrades, research and ships are only offered if the player can afford them from their stock and one day of mining. If a
basic resource is short, moving up to half of the miners counts too, as long as the player knows asteroids with enough of
it; otherwise a single missing resource would block nearly every offer. A level that costs more than the station can store
is never asked for. If a neglected research branch has nothing fitting, the next one moves up.

**Drawing the five**

- at most two of one kind, and then with different targets;
- at least three different kinds;
- at least three offers without salvage;
- at most two offers above 4 hours of effort;
- two mining contracts together ask for at most 90% of the mining rate;
- a contract from the day before only if nothing else fits, which happens to new players;
- fewer than five if nothing else fits. The Relay never offers something impossible.

**Not part of it**

- **Attacks:** friends could arrange them, and abandoned stations would be the fastest contract.
- **Transports between own stations:** sending goods back and forth is no work.
- **Exploration:** every drone creates a sector for good. As a daily contract it would inflate the map and spread the few
  players even further apart.

### Mining targets

The basis is what the player's miners brought home per hour, over all stations and the last 72 hours. What was lost to
full storage is included, otherwise a full warehouse would make the target easier. If the oldest station is younger, the time
since it was founded counts, but at least 6 hours. If the last 6 hours brought more per hour, they count instead. Only asteroids inside the scanner that the player's own miners can work
count as within reach.

- A resource is eligible if it makes up **at most 40%** of the total rate.
- **Target rate** = the current rate × 1.5, at least 25% of the total rate. That is 2 to 6 hours of effort.
  Kyber and Astatine only get the × 1.5: a quarter of the fleet on Kyber would be far too much.
- **Target** = target rate × 24 hours.

| Player      | Mines per hour               | Possible contract | Needed                           |
| ----------- | ---------------------------- | ----------------- | -------------------------------- |
| Established | 5,000 Titanium, 2,500 Carbon | 90,000 Carbon     | Carbon at 3,750 per hour         |
| New         | 600 Titanium, 400 Carbon     | 6,000 Hydrogenium | first miners sent to Hydrogenium |

Two further checks:

- **Storage.** Only what arrives in storage counts. If the target exceeds the free storage of all stations together,
  amount and deadline are halved, in the example to 45,000 in 12 hours. If it still does not fit, the offer is dropped.
- **Reach.** The player knows asteroids with enough of the resource, and their miners could deliver the target rate from
  there. Kyber and Astatine need the matching research.

## Rewards

**Value: half the effort.** Four hours of effort bring two hours of income. The player also keeps what they mined
or built, so the reward is a bonus for the detour and not a wage.

| Contract                          | Effort | Reward |
| --------------------------------- | ------ | ------ |
| Established player, 90,000 Carbon | 4 h    | 15,000 |
| New player, 6,000 Hydrogenium     | 6 h    | 3,000  |

Since at most two offers lie above 4 hours, three contracts come to at most 16 hours of effort and pay at most 8
hours of income. Most offers are far smaller, so a usual day stays near a sixth of the daily income.

**Kinds of reward**

| Kind         | Content                                                                    | Example                     |
| ------------ | -------------------------------------------------------------------------- | --------------------------- |
| **Supplies** | the resource the player lacks most                                         | 15,000 Hydrogenium          |
| **Grant**    | resources in the mix of an open upgrade or research; free to use otherwise | covers part of Weapons 5    |
| **Ships**    | ships the player can already build, the rest in resources                  | 1 Hauler and 4,600 Titanium |

- **What is missing** follows from the costs of the next levels the player could start, minus the stock. Resources a
  station has room for come first. Only with every storage full does the player have to make room.
- **Grants** pay only what the goal still needs beyond the stock and cover at least a fifth of that; otherwise the contract
  pays supplies.
- **No crumbs.** A resource or ships worth less than a tenth of the reward are left out.
- **Mixed board.** The five offers carry at least two kinds of reward, so that the choice is between an easy task and a
  fitting reward.
- A mining contract never pays in the resource it asks for.
- **No flood.** One resource comes in at most 6 hours of the player's own mining of it, the others pay the rest. What they
  hardly mine counts with an average share of their basic mining. If all of them are at their most, the contract pays
  less.
- **Ships** make up at most half the value, at most five of them, at most two miners, and never Settlers. Without this limit a
  reward of 15,000 would be 78 Moles.
- **Kyber and Astatine** only if exactly they are missing and researched: one unit counts as ten basic ones. They make up
  at most half the value and come in amounts of at least 100; a reward too small for that pays none.
- Nothing increases influence directly. It rises when a reward is built into something, and through rewarded ships like
  through any other ship.
- Target and reward are fixed when the offer is created.

**Later:** standing with the Relay, with ranks and titles but without advantages.

## Pitfalls

| Case                                            | Behavior                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| Mining less on purpose to get easy targets      | Does not pay off: the reward falls too, and three days of mining are missing    |
| It feels arbitrary                              | Every contract names its reason                                                 |
| Storage or hangar full when collecting          | Rejected with the reason, nothing is capped; 7 days to make room                |
| Several stations                                | Progress counts for the account. The player chooses the station when collecting |
| Lagging building with several stations          | The contract names station and building                                         |
| Named station destroyed                         | The contract ends, and its place for the day is free again                      |
| All stations destroyed                          | Other contracts keep running; collecting needs an active station                |
| Server offline at the deadline                  | What counts is when the work was due, not when it was settled                   |
| Upgrade cancelled and restarted                 | Only a completed level counts                                                   |
| Too many lists beside missions and achievements | One place in the overview; contracts only after chapter 1                       |

**Bots** get no contracts yet. Later they use the same service: they accept the offers that fit their current goal and
collect what is fulfilled.

## UI

- **Card “Orion Relay”** in the situation overview: running contracts with progress and remaining time, below it “2 of 3
  accepted today”.
- **Contract board** as a modal: five offers with the Relay's text, reason, target, deadline and reward.
- The board says that work finished before accepting does not count.
- **Show** opens the matching panel. A contract that can be collected appears in the attention bar.
- Every collection writes a logbook entry.

## Technology

### What exists

- `spacecraft_trips` keeps every `mining_return` with `arrives_at`, the credited cargo and `cargo_lost`. The mining rate
  comes from there; Salvagers are left out by ship type.
- `recordProgress(tx, at, events, changes)` in `achievements` runs in the transaction that settles the work. `at` is the
  time the work was due, and the events carry resource, building, defense, research and level.
- `creditStationResources` and `addRewardSpacecraft` pay out and respect storage and hangar.
- `listInfluence(db, userId)` supplies the influence of one player.

The logbook foundation of the old draft is therefore no longer needed.

### Data

Table `user_contracts`: user, contract day, position, target and reward as offered (JSON), effort and value for balancing,
amount needed, progress, `accepted_at`, `ends_at`, `completed_at`, `returned_at`, `collected_at`. Unique per user, contract
day and position. It belongs to `achievements`, the lowest module that needs it, because progress is written there. Like
`user_counters` it has no foreign key to `users`; deleting an account clears it by hand.

### Service

- **Offers** are created in `contracts` on layer 6 at the first read of the contract day, drawn from user ID and day.
  The user row is locked while they are stored, so two reads cannot mix two boards.
- **Accepting** locks research or station besides the user row, so no level is settled between counting the levels already
  there and accepting. It checks the daily limit and running targets.
- **Progress** is added by `recordContractWork` (`achievements/contract-work.ts`) to running contracts, in the same
  transaction as the work and only if it was due before `ends_at`, for mining and ships also after `accepted_at`. So it
  counts once and survives crashes and downtime. Ships are passed with their key, one by one.
- **Settling late work.** After a downtime a contract can show as expired until the tick has settled work due before its
  deadline; then it is fulfilled after all.
- **Collecting** credits the station first and then sets `collected_at` only if it is empty; otherwise everything rolls back.
  This keeps the lock order of settlements: station first, contract last.
- Time always comes from the `GameExecutionContext`.

### API

- `GET /me/contracts`: offers, running contracts with progress, daily limit, next change.
- `POST /me/contracts/:id/accept`, `/return`, `/collect` (with `stationId`).

### Tests

- **Unit:** same inputs give the same offers; drawing rules; effort, bundled levels and mining targets with the examples above, with full storage and
  with a new account; no offer that is fulfilled at the current pace; reward limits for ships and rare resources.
- **Integration:** simultaneous collecting pays once; simultaneous accepting does not exceed three; a full storage or hangar
  rolls back; work due shortly before and after the deadline, also when settled late; contracts of others are neither
  readable nor collectable.

## Balancing and testing

All values lie in one file in `packages/game-config`: effort limits, reward share, bundling, and a **factor per kind** that
starts at 1. If one kind turns out too easy or too tedious, only its factor changes, for offers created from then on.

1. **Profiles, automatic.** `contract-offers.test.ts` draws 300 days each for eleven invented players: new, middle, large, raider,
   one-sided miner, one building far behind, everything maxed, several stations and more, plus 40 days each for a hundred
   generated ones: ten stages from level 2 to 18 in ten styles, such as uneven buildings, only miners, many warships, full
   storage with one resource missing, or a full hangar. It fails if an offer needs no
   change, lies outside 1 to 6 hours of effort or if a day pays more than 8 hours of income. `npm run contracts:report`
   prints the offers for reading, with `--profile "Level 8"` also those of the generated players.
2. **Playtest with bots,** 72 hours with and without contracts. It shows whether contracts speed up growth too much: the
   second station stays in the band of 1–2 days, rewards stay below 17% of the mining yield. It does not show whether
   contracts are fun.
3. **Trial run on the live server.** The Relay draws offers for the real players, but only the admin panel shows them.
   Players notice nothing, and nothing is stored or paid. It covers the players of the last 7 days, with today and the next two
   days drawn from the state of now. A few days are enough to see whether the offers fit real stations.
4. **Live, with figures in the admin panel:** offered, accepted, fulfilled and returned per kind and income step. A kind that
   is always accepted is too generous, one that is never accepted or often fails is too hard.

With only a few players the figures of step 4 say little; asking them is worth more.

## Slices

1. **Drawing and measuring.** Done.
2. **Playable:** accepting, progress, collecting, card and board, with all rewards. Done; playtest before it goes live.
3. **Bots** and the **figures** in the admin panel.
4. **Salvage.**

## Open decisions

1. Are 1.5 times the current rate, 24 hours and half the effort the right starting values?
2. Is 100 the right least amount for Kyber and Astatine?
3. Which standing, ranks and titles the Relay gives later.
