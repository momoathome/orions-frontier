# Spec: daily contracts

Status: draft from 2026-12-19, none of it is built. Decided on 2026-12-24: contracts give resources, as a limited
exception to the design compass. Backlog item 5 in the [design compass](./design-compass.md#backlog). Name in the
game: **Orion Contracts**.

## Goal

A small occasion every day to do something different from yesterday. The player chooses up to three of five offers,
keeps playing normally and collects the reward. Whoever looks in once in the evening manages this just as well as
somebody who is there every ten minutes.

## Short answers

| Question                               | Proposal                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------- |
| Does everything rotate every 24 hours? | The offers do, at 04:00 UTC. Accepted contracts do not.                     |
| What happens to half-finished ones?    | They keep running until the end of the following day, that is, 24–48 hours. |
| Does everyone get the same ones?       | No. Everyone gets their own, matching their progress.                       |
| Can I choose?                          | Yes, up to three of five, one per category.                                 |
| Who do they come from?                 | From the Orion Relay, an ancient automatic transmitter station.             |
| What do they give?                     | Resources, about 1 to 1.5 hours of income per contract.                     |
| Do the rewards scale?                  | Yes, in five tiers by influence.                                            |
| Beginners and players with 4 stations? | Same rules, different targets, amounts and kinds of contract.               |
| Is there influence?                    | Not directly. It rises only when the reward is built into something.        |

## Story

The **Orion Relay** dates from the time when a consortium wanted to open up the Frontier. The consortium has
disappeared, the relay keeps transmitting. Every day it posts contracts and pays with cargo drones from depots that
nobody has ever found. Whether anyone is still listening, nobody knows.

- A machine as the client explains why the contracts arrive on time, why everyone is paid by the same rules and why it
  does not care who fights whom.
- It fits the ruins and megastructures on the map and leaves open whether the relay itself becomes a place one day.
- Every contract carries one or two sentences in its dry tone, for example: “Carbon reserves below forecast. Forecast
  is 212 years old. Deliver anyway.”

## Flow

1. **Offer.** A new contract day begins at 04:00 UTC (05:00 or 06:00 German time). Every player gets five offers, one per
   category. The time is at night so that no evening player has to change plans in the middle of a session.
2. **Accept.** Up to three per contract day, free of charge. From now on progress counts; what was finished before does
   not count. What was **started** before and finishes afterwards counts.
3. **Duration.** An accepted contract ends with the **following** contract day. Whoever accepts at 8 p.m. has time until
   early in the morning of the day after tomorrow and only needs to come back once the next evening.
4. **Collect.** A fulfilled contract can still be collected for 7 days after its end.
5. **Expiry.** A contract that is not fulfilled disappears at the end of its duration. There is no penalty and no partial
   reward. Partial rewards would devalue the decision and make accepting all contracts always right.

Further rules:

- **One open contract per category.** If yesterday's construction contract is still running, today's construction offer
  is locked until the old one is collected, returned or expired. This way the same action never counts for two contracts
  of the same kind.
- **Returning** is possible at any time without a penalty. The slot of the day is used up nevertheless.
- **Offers that are not accepted** expire at the change and do not accumulate.
- **No streaks, no weekly bonus, no rerolling.** Whoever misses a day loses the offers of that day and nothing else.

## Kinds of contract

Each category supplies exactly one offer. The relay only offers what the player can manage today. If nothing fits in a
category, there is one offer less that day.

| Category         | Contract                                           | Offered if                                  | Difficulty |
| ---------------- | -------------------------------------------------- | ------------------------------------------- | ---------- |
| **Extraction**   | Mine an amount of a certain basic resource         | always                                      | normal     |
| **Construction** | Complete 2 upgrades, only 1 from tier 4            | always                                      | normal     |
| **Research**     | Complete 1 research level                          | a research is possible                      | normal     |
| **Survey**       | Bring 1 expedition to its target                   | Long-Range Survey researched                | hard       |
|                  | or: salvage an amount from wrecks and debris       | a Salvager is available                     | hard       |
| **Defense**      | Complete 1 defense upgrade                         | always                                      | normal     |
|                  | or: win 1 attack in which the defender loses ships | own protection over, combat fleet available | hard       |

- **“Always”** means: as long as something can be upgraded.
- **Construction** counts buildings and defenses. From tier 4 one is enough, because an upgrade to level 15 already takes
  14–27 hours.
- **Every play style finds three.** Combat, expedition and salvage are never necessary to get to three offers. The relay
  therefore offers the attack only if there is also a research offer; otherwise the defense upgrade comes.
- **Combat against resistance.** An attack on an empty station does not count, otherwise abandoned stations would be the
  fastest contract. Protection and alliance rules apply unchanged.
- **Overlap.** A defense upgrade may count for Construction and Defense at the same time. Seeing such combinations is part
  of the choice.
- **Later:** transport between own stations (sending back and forth must not count) and shared alliance contracts.

### Amount for Extraction and salvage

Extraction demands about **3 hours of income of the tier** in one resource, salvage about 2 hours in any resources. What
arrives in storage is counted; what is lost because storage is full does not count.

## Tiers and rewards

The tier depends on the influence when the offers are created. Target and reward are fixed after that.

| Tier | Influence   | Income/h (assumption) | Extraction | Reward normal | Reward hard |
| ---- | ----------- | --------------------- | ---------- | ------------- | ----------- |
| 1    | under 300   | 1,000                 | 3,000      | 1,000         | 1,500       |
| 2    | from 300    | 1,500                 | 4,500      | 1,500         | 2,250       |
| 3    | from 1,000  | 1,750                 | 5,250      | 1,750         | 2,600       |
| 4    | from 3,000  | 2,500                 | 7,500      | 2,500         | 3,750       |
| 5    | from 10,000 | 3,500                 | 10,500     | 3,500         | 5,250       |

**Origin of the numbers.** From 13 existing playtest reports with 24 to 288 hours, only bots. The 168-hour run is missing
because its report contains no influence. Delivered resources per day in the median, averaged over the whole run and
sorted by the influence at the end:

| Influence   | Participants | per day | per hour |
| ----------- | ------------ | ------- | -------- |
| under 300   | 63           | 26,100  | 1,090    |
| 300–999     | 137          | 38,300  | 1,600    |
| 1,000–2,999 | 45           | 42,400  | 1,770    |
| 3,000–9,999 | 2            | 63,200  | 2,630    |

- Tier 4 rests on two participants, tier 5 is estimated. Players with four or more stations also occur only once. Check
  with a long playtest before the deploy.
- Between the first and the third row, influence grows tenfold in the median, income only by a factor of 1.6. Hence fixed
  tiers instead of a reward that grows linearly with influence.

**What this means.** Three normal contracts bring 3 hours of income, that is, about 12% of a day. The maximum is two hard
ones and one normal one: 4 hours or 17%. In tier 1 one contract pays for most of Core 3 (1,240), in tier 3 about an eighth
of Core 8 (14,900).

**Mix.** Every offer shows its reward beforehand, in one of three mixes. This way one's own need also decides the choice:

| Mix        | Carbon | Titanium | Hydrogenium |
| ---------- | ------ | -------- | ----------- |
| Structural | 55%    | 35%      | 10%         |
| Military   | 25%    | 50%      | 25%         |
| Fuel       | 20%    | 25%      | 55%         |

No ships, no speedups, no premium currency. For now there is no Kyber and no Astatine, because wrecks and combat should
remain their source.

### Influence

Influence is the sum of the invested resources divided by 100 and not a balance. Direct points would break this rule and
turn the ranking into an attendance list. If a player builds something with a reward of 1,000, their influence rises by 10,
in ships by 5.

### Relation to the design compass

The compass says: “No mechanical yield bonus for being active.” Daily contracts are a small bonus for dropping by, that
cannot be argued away. It is justifiable because it is strictly limited: at most three per day, one visit a day is enough,
more clicking brings nothing. The exception is decided and stated in the [compass](./design-compass.md#active-players).

## Beginners and large players

- **Unlock:** Chapter 1 of the beginner missions claimed or account older than 24 hours. This way the contracts do not
  compete with the first guidance, and whoever hides the missions is not locked out.
- **Next to chapter 2:** Both run in parallel. The beginner missions lead, the contracts add resources. The same research
  may count for both.
- **Several stations:** Progress counts across all stations together. There are neither more contracts nor a factor per
  station, otherwise expansion would be rewarded twice. Whoever has more stations fulfils more easily and rises in tier
  through their influence.

## Edge cases

| Case                                 | Behavior                                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Storage full                         | Collecting is rejected, nothing is capped. 7 days to make room.                                                        |
| Several stations                     | The player chooses the target station when collecting, the oldest is preselected.                                      |
| Station destroyed                    | The contract belongs to the account and keeps running. No collecting without an active station.                        |
| Tier rises during a contract         | Target and reward stay, only new offers use the new tier.                                                              |
| Influence falls through fleet losses | The next offers can be one tier lower.                                                                                 |
| Server was offline at the expiry     | What counts is when the action was due, not when it was settled.                                                       |
| Offer no longer fits                 | It stays, the player takes another one.                                                                                |
| Second accounts                      | Limited per account. Moving between accounts remains the open question from the [transport plan](./transport-plan.md). |

**Bots** use the same service: in the decision tick they accept the first three matching offers without an attack and
collect what is fulfilled. They do not pursue contracts as a goal of their own. This keeps the comparison with players fair
and supplies measurements in the playtest.

## UI

- **Card “Orion Contracts”** in the situation overview below the briefing card: accepted contracts with progress and
  remaining time, below it “2 of 3 accepted today”.
- **Contract board** as a modal: five offers with the relay's text, target, reward as `CostList` and **Accept**. Locked offers
  name the reason. Countdown to the next offers.
- **Show** opens the matching panel, **Claim** credits, **Return** gives back.
- A contract that can be collected appears in the attention bar. New offers do not, otherwise the occasion becomes a duty.
- Every collection writes a logbook entry. No toasts.

## Technology

### Data

Kinds of contract, tiers, mixes and limits are pure data in `packages/game-config/src/contracts.ts`. New table with migration
and schema export:

```ts
user_contracts(
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  contract_day date not null,          // contract day, changes at 04:00 UTC
  category varchar(16) not null,
  kind varchar(32) not null,
  resource_key varchar(32),            // Extraction only
  target integer not null,
  reward jsonb not null,
  accepted_at timestamp,
  expires_at timestamp,                // set when accepted
  returned_at timestamp,
  claimed_at timestamp,
  unique (user_id, contract_day, category)
)
```

“One open contract per category” cannot be expressed as a unique index because “open” depends on time. The service checks the
rule when accepting, under the lock of the user row.

### Service

New folder `services/contracts` on **layer 6** next to `transport`: it reads `combat`, `ranking` and `onboarding` (layer 5), and
`bot` (layer 7) uses it. To be entered in `.dependency-cruiser.cjs` and in the services README.

- **Offers** are created at the first read of the contract day, with `SeededRng` from user ID and day, and stored with
  `ON CONFLICT DO NOTHING`. No timed job; whoever does not come creates no rows. They are stored because tier and requirements
  change in the course of the day.
- **Accepting** locks the user row, checks the daily limit and open category and sets `accepted_at` and `expires_at`.
- **Progress** is counted on read, in the window from `accepted_at` to `expires_at`.
- **Collecting** checks the progress, sets `claimed_at` only if it is empty and credits with `creditStationResources`. The contract
  row prevents double payment. The user row is **not** locked here: `startAttack` locks first the station, then the users, and the
  reverse order could deadlock with it. If not everything fits into storage, the transaction rolls back, as with the beginner
  missions.
- Time always comes from the `GameExecutionContext` so that playtest and time-lapse are correct.

For the tier, `ranking` needs a function for the influence of **one** player; today `getRanking` loads all.

### Where the progress comes from

| Contract                    | Source                                                                                      | State                                 |
| --------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------- |
| Extraction                  | `spacecraft_trips`, `mining_return`, `arrives_at`; manifest = credit                        | available, filter miners by ship type |
| Salvage                     | as Extraction, Salvagers                                                                    | available                             |
| Expedition                  | `world_missions`, `arrives_at`                                                              | add counting with a time window       |
| Attack                      | `combat_missions` with `arrives_at` of the **outbound flight**, `winner`, `defender_losses` | add counting with a time window       |
| Upgrades, defense, research | `logbook_entries`, type and `occurred_at`                                                   | see below                             |

**Do not use `resolved_at`.** When the fleet returns, the combat overwrites the field with the return time. A fulfilled contract
could thus fall out of the time window and be open again.

**Weak point logbook.** Buildings and research store only their current level, not when it was reached. The only history is the
logbook, and that is written after the completing transaction: a crash exactly in between loses the entry. For the display this was
acceptable, for a reward it is not. Proposal: in future, write these three entries **in** the completing transaction. The logbook is
unique per event, so writing twice does no harm. `logbook` is on layer 1 and reachable for `station`.

### API

- `GET /me/contracts`: offers, open contracts with progress, daily limit, next change.
- `POST /me/contracts/:id/accept`, `/return`, `/claim` (with `stationId`).

### Tests

- Unit: offers are the same for the same inputs, offer only what is feasible, and every state from the unlock onwards gets at least
  three offers without combat, expedition and salvage; tier limits; day change at 04:00 UTC.
- Integration: simultaneous collecting pays once; simultaneous accepting does not exceed three; full storage rolls back; events
  shortly before and after the expiry; contracts of others are neither readable nor collectable; upgrade and logbook entry are
  created together.
- Playtest over 72 hours with and without contracts: the second station stays in the band of 1–2 days, and the contracts are below 17%
  of the mining yield.

## Implementation in slices

1. **Foundation:** logbook entries in the transaction, influence per player, counts with a time window.
2. **First cut:** configuration, table, service, API, bots. Kinds of contract Extraction, Construction, Research and Defense
   (upgrade). That is four offers and three slots.
3. **Interface:** card, contract board, texts of the relay.
4. **Playtest** and adjusting the numbers.
5. **Second cut:** expedition, salvage, attack.

After that, only if needed: transport and alliance contracts, titles through “Fame and individuality”, the relay as a place on the
map.

## Open decisions

1. **Name and story:** Orion Contracts from the Orion Relay, or Belt Bulletin or Frontier Contracts.
2. **Attack contracts:** Should the relay encourage attacks on other players at all? The proposal is yes, because PvP is the first
   pillar, but only in the second cut.
