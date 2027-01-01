# Implementation plan: achievements

Status: completely built on 2026-12-25. Part of backlog item 4 (“Fame and individuality”) in the
[design compass](./design-compass.md#backlog). Overview and five effects to try out: [mockup](./mockups/achievements.html), open it in the browser.

## Goal

Every player always has a next goal in view. Whoever reaches it gets a big moment: the badge flies towards them from the middle of the screen.

There are 30 lines with five tiers each and 12 one-time feats, 162 achievements in total. Everything counts for the whole account, across all stations, also
beyond the loss of a station.

## Starting point

- Almost every countable action already results in an event (`lib/completion-events.ts`), with amounts and player.
- The logbook is no good as a source. It is written only after the transaction has completed, a crash in between loses the entry. A counter must lose nothing.
- The signal path to the browser (`packages/shared/src/realtime.ts`) and generated sounds including volume (`features/notifications/sounds.ts`) exist.
- There is no public server yet, so there is no old progress to add either.

## Decisions

| Question                      | Decision                                                         |
| ----------------------------- | ---------------------------------------------------------------- |
| Which effect?                 | Supernova for all tiers and feats.                               |
| Do achievements give bonuses? | No, only fame, like the titles. Otherwise they become a duty.    |
| What counts as delivered?     | Only what arrives in storage. What is lost does not count.       |
| Do bots count?                | Yes, through the same path. They just get no display.            |
| Do others see the progress?   | Not at first. Later in the player profile.                       |
| Achievements for logging in?  | No, and not for messages either. That creates pressure and spam. |

**Deviation from the UI rules:** [R9](./ui-principles.md) wants results shown at the object instead of as an overlay. The full-screen moment breaks this deliberately.
It remains reserved for the achievements.

## The catalog

Rough time target: tier I on the first day, II in the first week, III in the first month, IV after a quarter of a year, V after about a year. The basis for mining and
construction are the daily values from the 7-day test with 32 bots, about 4,000 Carbon, 2,200 Hydrogenium and 10 building levels per player. The values for combat are
estimated, because the bots fight too rarely. Check once more before the launch.

### Mining

| Achievement        | Goal                                       |     I |    II |    III |      IV |         V |
| ------------------ | ------------------------------------------ | ----: | ----: | -----: | ------: | --------: |
| **Black Gold**     | Deliver … Carbon to your stations          | 1,000 | 8,000 | 50,000 | 250,000 | 1,200,000 |
| **Hull Stock**     | Deliver … Titanium to your stations        | 1,000 | 8,000 | 50,000 | 250,000 | 1,200,000 |
| **Fuel Line**      | Deliver … Hydrogenium to your stations     |   500 | 4,000 | 25,000 | 125,000 |   600,000 |
| **Kyber Vein**     | Deliver … Kyber Crystal to your stations   |   100 |   800 |  5,000 |  25,000 |   120,000 |
| **Star Salt**      | Deliver … Astatine to your stations        |   150 | 1,200 |  8,000 |  40,000 |   200,000 |
| **Round Trip**     | Complete … mining deliveries               |    10 |   150 |  1,000 |   5,000 |    25,000 |
| **Picked Clean**   | Exhaust … asteroids                        |     1 |    10 |     75 |     350 |     1,500 |
| **Salvage Rights** | Salvage … resources from wrecks and debris |   500 | 4,000 | 25,000 | 125,000 |   600,000 |
| **Autopilot**      | Have … miners reassigned on their own      |     5 |    50 |    250 |   1,000 |     5,000 |

### Logistics

| Achievement      | Goal                                   |     I |     II |    III |      IV |         V |
| ---------------- | -------------------------------------- | ----: | -----: | -----: | ------: | --------: |
| **Supply Lines** | Ship … resources between your stations | 1,000 | 10,000 | 75,000 | 400,000 | 2,000,000 |
| **Warp Speed**   | Finish … flights with the warp drive   |     1 |     25 |    200 |   1,000 |     5,000 |

### Construction

| Achievement       | Goal                         |   I |  II | III |  IV |     V |
| ----------------- | ---------------------------- | --: | --: | --: | --: | ----: |
| **Foundation**    | Complete … building upgrades |  10 |  50 | 150 | 400 | 1,000 |
| **Reactor Heart** | Raise a Core to level …      |   3 |   6 |  10 |  15 |    20 |
| **Deep Vaults**   | Raise a Warehouse to level … |   3 |   6 |  10 |  15 |    20 |
| **Watchful Eye**  | Raise a Scanner to level …   |   3 |   6 |  10 |  15 |    20 |
| **Bulwark**       | Complete … defense upgrades  |   3 |  15 |  50 | 120 |   300 |

### Fleet

| Achievement        | Goal                                    |   I |  II | III |    IV |     V |
| ------------------ | --------------------------------------- | --: | --: | --: | ----: | ----: |
| **Shipwright**     | Build … ships                           |   5 |  50 | 250 | 1,000 | 5,000 |
| **Drill Sergeant** | Build … miners                          |   3 |  15 |  50 |   150 |   500 |
| **Strike Wing**    | Build … warships                        |   5 |  50 | 250 | 1,000 | 5,000 |
| **Heavy Metal**    | Build … heavy warships, Horus or Reaper |   1 |   5 |  25 |    75 |   250 |

### Research

| Achievement      | Goal                       |   I |  II | III |  IV |   V |
| ---------------- | -------------------------- | --: | --: | --: | --: | --: |
| **Curious Mind** | Complete … research levels |   1 |  10 |  30 |  60 |  98 |

### Exploration

| Achievement       | Goal                   |   I |  II | III |  IV |   V |
| ----------------- | ---------------------- | --: | --: | --: | --: | --: |
| **Into the Dark** | Complete … expeditions |   1 |   5 |  15 |  40 | 100 |
| **New Horizons**  | Found … colonies       |   1 |   2 |   4 |   6 |   8 |

### Combat

| Achievement         | Goal                                |   I |    II |    III |      IV |       V |
| ------------------- | ----------------------------------- | --: | ----: | -----: | ------: | ------: |
| **First Strike**    | Win … attacks                       |   1 |     5 |     25 |     100 |     400 |
| **Hold the Line**   | Repel … attacks on your stations    |   1 |     5 |     25 |     100 |     400 |
| **Scrap Maker**     | Destroy … enemy ships               |   5 |    50 |    400 |   2,500 |  15,000 |
| **Plunder**         | Bring home … looted resources       | 250 | 2,500 | 20,000 | 120,000 | 600,000 |
| **Untouched**       | Win … battles without losing a ship |   1 |     5 |     20 |      75 |     250 |
| **Station Breaker** | Destroy … enemy stations            |   1 |     3 |     10 |      25 |      75 |

### Alliance

| Achievement         | Goal                           |   I |  II | III |  IV |   V |
| ------------------- | ------------------------------ | --: | --: | --: | --: | --: |
| **Comrade in Arms** | Send … fleets to defend allies |   1 |   5 |  20 |  75 | 250 |

### Feats, one-time

| Achievement         | Goal                                                |
| ------------------- | --------------------------------------------------- |
| **Full Spectrum**   | Deliver all five resources                          |
| **Briefed**         | Finish every briefing chapter                       |
| **Overflow**        | Lose 10,000 resources to a full storage             |
| **Lone Wolf**       | Win an attack with a single ship                    |
| **Wipeout**         | Lose a whole fleet of 5 or more ships in one attack |
| **Not Today**       | Survive an attack with under 10% integrity          |
| **Payback**         | Beat a player within a day of their attack on you   |
| **Phoenix**         | Found a new station after losing your last one      |
| **Fortress**        | Max out all four defenses of one station            |
| **Gatecrasher**     | Salvage an Ancient Gate                             |
| **Ark Raider**      | Salvage a Derelict Ark                              |
| **Sphere Splinter** | Salvage a Dyson Fragment                            |

**Fixed upper limits:** 98 is the sum of all research levels, 20 the highest building level, 8 the highest number of colonies. A test compares these values with the
game rules so that tier V never becomes unreachable.

## The moment

When something is unlocked, it goes like this:

1. The server reports a new achievement. The page loads all that have not been shown yet.
2. The map goes dark, the effect runs for two to three and a half seconds.
3. The badge comes to rest, with name, tier, condition and “Continue”. One click skips the effect, a second one closes.

The supernova was chosen. The options were:

| Variant          | Impression                                  | Time until the text |
| ---------------- | ------------------------------------------- | ------------------- |
| 1. Warp jump     | fast and direct                             | 2.0 s               |
| 2. Supernova     | strongest explosion, tension by the silence | 2.5 s               |
| 3. Star forge    | crafted, hard impact                        | 2.8 s               |
| 4. Crystal break | splinters fly past the player               | 2.7 s               |
| 5. Ancient Gate  | slow and solemn, fits the game world        | 3.4 s               |

**Rules so that it does not annoy:**

- Several new achievements play one after another, the highest last. Each settled badge stands for 3 seconds, then the next one starts. “Next” goes on at once, “Skip all” or
  Escape ends the series. If a line jumps across several tiers, only the highest counts.
- The effect waits until the tab is visible, no window is open and no combat is being played.
- An achievement counts as shown only when the effect begins. Whoever reloads before that misses nothing.
- Particles, light and sound grow with the tier.
- With reduced motion in the operating system, the badge appears without flight, flash and shaking.
- The sound has its own volume under Settings › Game, because that of the notifications is visible only when they are on. At zero it stays off. Without a previous input the
  browser allows no sound, then the effect runs silently.

## Technology

### Counting

| Table               | Fields                                           | Purpose                         |
| ------------------- | ------------------------------------------------ | ------------------------------- |
| `user_counters`     | player, key, value                               | sums and highest values         |
| `user_achievements` | player, achievement, tier, unlocked at, shown at | what has been reached and shown |

Both have the player in the primary key, the migration is `0045`. A foreign key to the account is missing on purpose: it would lock the account row while counting, while the
settlement already holds stations, and could thus deadlock with an attack. Deleting the account clears both tables itself.

A pure function translates events into counter changes. `recordProgress` writes them **in the same transaction** that settles the action and enters the tiers that were passed. So
every action counts exactly once, also after a crash or with two simultaneous processes.

- Call sites: arrival of flights, finished buildings, ships and research, missions, new station, chapters of the introduction.
- The call is the last step before the commit and sorts by player and key. Otherwise two transactions could block each other.
- Only after the commit does the signal `achievement_unlocked` go to the browser, along with an entry in the logbook.

**What the events lacked for this and what has now been added:**

| For                                   | Added                                                        |
| ------------------------------------- | ------------------------------------------------------------ |
| Salvage Rights, the three wreck feats | kind of the asteroid in the delivery, emptied large wreck    |
| Warp Speed                            | arrival of a flight with warp, the flight already knows this |
| Combat lines, Lone Wolf, Wipeout      | fleet size and an entry for the defender too                 |
| Comrade in Arms                       | arrival of a fleet at the ally                               |
| Fortress, Payback, Phoenix            | one small query each at the matching action                  |

**Reveal nothing:** Progress must not show more than the combat report. Today an attacker without ships returning sees the number of destroyed ships but not the types. Scrap Maker
therefore counts only the number. New combat lines must pass the same check.

### Interface

- `GET /me/achievements`: counters, tiers reached, what has not been shown yet. Only for one's own account.
- `POST /me/achievements/seen`: remembers what has been shown. Sending it several times changes nothing.

### Structure

| Place                                      | Content                                     |
| ------------------------------------------ | ------------------------------------------- |
| `packages/game-config/src/achievements.ts` | the catalog with keys, goals and thresholds |
| `packages/shared`                          | response formats and the new signal         |
| `apps/api/src/services/achievements`       | counting and reading, new module on layer 1 |
| `apps/frontend/src/features/achievements`  | overview, badges, queue and effect          |

The effect is loaded only when it is needed. It draws on a surface above the map and needs no new library and no image files. The code from the mockup is the template.

## The overview

An item of its own in the top bar opens the window:

- total, for example “53 / 162”
- “Almost there”: the three lines that are closest to the next tier
- all lines by category, with badge, goal, bar and all five thresholds
- the feats, readable from the start
- a click on a badge that has been reached plays the effect once more

## Order

All three steps are implemented. Only the test run for the thresholds is open, see [Known limits](#known-limits).

### 1. Counting and overview

Tables, counting function, interface and the window for everything the events already provide today: mining, transports, construction, fleet, research, exploration. After that the
progress is visible and correct.

### 2. The moment

The chosen effect with sound, queue, series after an absence and reduced motion.

### 3. Combat, alliance and feats

The missing details in the events, then the remaining lines. After that a test run to check the thresholds.

## Tests

- **Unit:** which event changes which counter. Tiers exactly at the threshold, a jump across several tiers. Every line rises, the fixed upper limits are reachable.
- **Integration:** Two processes settle the same flight, it counts once. If the settlement is aborted, nothing counts. Two stations pay into the same account. Progress of others is not
  readable. Deleting the account removes everything.
- **Frontend:** The queue waits for the visible tab and combines several.
- **By hand:** a real unlock in the running game, several at once, narrow width, reduced motion. Still open: a weaker computer.

## Known limits

- **The thresholds of the combat lines** are estimated. Check after the first weeks with real players. A higher threshold takes no tier away from anyone who has reached it.
- **Supply Lines** can be filled by sending back and forth. That costs flight time and brings no advantage, so it stays that way for now.
- **Combats between one's own second accounts** count. As soon as the progress becomes public, this needs a rule.

## Not included

Rewards, display for other players, rankings by achievements, notifications outside the tab, titles and Hall of Fame ([own plan](./hall-of-fame-plan.md)).
