# Spec: beginner missions

Status: first cut implemented ([implementation plan](./onboarding-plan.md)), decisions from
2026-12-01.

## Goal

A voluntary, guided chain up to the second station. It explains every step in the real game, points
to the right panel and pays for the next step with its reward. It never blocks and can be hidden.

## Decisions

- **For bots too.** New stations start with one Mole; the rewards are part of the start. Bots claim
  completed missions in their decision tick through the same service.
- **One Mole as a reward** at the end of chapter 1 is fine.
- **Spreading instead of stacking comes early:** With the second Mole (mission 4) the player already
  learns that one miner each on Carbon, Titanium and Hydrogenium brings more than three miners on the
  same asteroid.
- **No Core step:** The Core only speeds up construction; storage is the more important first upgrade.
- **The second station is optional:** The chain ends with Colony Logistics. Whether and where to found
  a station is the player's own decision.
- **Attacks and salvage** are not part of the chain. Chapter 1 lays the groundwork with Weapons,
  Merlin and the Defense tab; the rest explains itself when it happens.

## Missions

Two chapters, thirteen missions, roughly the first 1–2 days.

**Chapter 1: Commissioning** (first hours, before the 24-hour protection ends)

1. Assign a Mole to an asteroid.
2. The first delivery arrives. Explains the round trip on the map.
3. Warehouse to level 2. Explains: storage decides how long you can be away, and protects part of the
   resources from looting.
4. Build a second Mole and send it to an asteroid with a **different** primary resource than the
   first. Fulfilled when two miners work asteroids with different primary resources. Reward: a Mole,
   with the hint to send it to the third resource. About 30–60 minutes up to here.
5. Start the first research: Extraction Algorithms (tier 1, needs only Laboratory 1).
6. Shipyard to level 2. Explains: higher Shipyard levels unlock new ship classes. Level 2 adds the
   Merlin (also needs Weapons Technology 1) and the Collector (also needs Cargo Compression 1).
7. Scanner to level 3. Explains: more range shows more asteroids and wrecks and spots attackers
   earlier.
8. Defense: research Weapons Technology 1 and build the first Merlin. Next to it is the countdown to
   the end of the protection and a pointer to the Defense tab.

**Chapter 2: Spreading out** (day 1–2)

9. Join or found an alliance. Voluntary and without a reward, otherwise it could be milked by founding
   and disbanding. **Skip** completes it; bots skip it this way as long as they belong to no alliance.
10. Research Spectral Analysis (needs Sensor Arrays 1, Scanner 5, Laboratory 3). Opens tier 3 of
    research.
11. Research Long-Range Survey (needs Ion Propulsion 1, Sensor Arrays 1, Laboratory 3).
12. Send a Voyager drone into an unknown sector.
13. Research Colony Logistics (needs Long-Range Survey, Ion Propulsion 2, Spectral Analysis,
    Laboratory 5, Core 5). After that the map shows free slots; founding is optional.

The briefing card shows the requirements that are no mission of their own (Sensor Arrays, Ion
Propulsion, Laboratory 3 and 5, Core 5, Scanner 5) as sub-items with check marks. **Show** opens the
first open one.

**Bonus, only when it fits:** salvage debris with a Collector as soon as debris is in range. Not part
of the fixed chain.

## Rewards

- Resources in the mix of the next step, roughly 50–100% of its cost: chapter 1 about 150–1k each,
  chapter 2 about 2–10k each. The values are placeholders until the playtest.
- At the end of each chapter a larger chunk and a logbook entry, after chapter 2 a title (a bridge to
  "Fame and individuality").
- No premium currency, no speed-ups.
- Guard rail: the second station must not come earlier than after about one day because of this.

## UI

- **Briefing card** in the overview: the current mission in one or two sentences with the reason why,
  progress, the reward as a `CostList` and a **Show** button that opens the right panel or centers the
  map on the target.
- **Claim** as soon as it is fulfilled. The resources visibly fly into the resource bar, no toast. If
  storage is full, the button warns instead of cutting the reward.
- **Chapter overview** as a small modal with check marks.
- **Hide** for veterans; nothing is forced.

## Technology

- Missions as data in `game-config`: key, chapter, condition, reward. The condition is a pure function
  of the game state (buildings, research, ships, assignments, stations).
- Progress is derived from the state when reading, not through events in every service. Only "first
  delivery" needs history; the existing deliveries are enough for that.
- Table `user_onboarding(user_id, mission_key, claimed_at)` with the primary key (user, key). Claiming
  checks the condition in one transaction, writes the row and books the reward, so every mission is
  paid out at most once.
- Bots claim in their decision tick without using up a decision slot.
- New service folder `onboarding` (`missions` are the world missions), placed above `station` and
  `missions`.
- Tests: unit tests for the conditions, one integration test for concurrent claiming.

## First cut

Chapters 1 and 2 with resources and a Mole, briefing card with Show and Claim. Titles and a radio
voice of the station follow later. The claiming mechanism can later carry the daily contracts.
