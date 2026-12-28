# Implementation plan: Hall of Fame and titles

Status: draft from 2026-12-24, none of it is built. First part of backlog item 4 (“Fame and individuality”) in the
[design compass](./design-compass.md#backlog).

## Goal

Large battles should become stories that the whole server knows. Everyone can read who beat whom and watch the combat on
the map. Titles next to the name show what somebody is known for, and they can be lost.

## Starting point

- The data is not in the logbook, which contains only text. It is in `combat_missions`: fleet, survivors, losses per ship
  type, winner. The code deletes these rows nowhere.
- A combat value is missing. Only the number of lost ships is stored, so 100 small fighters count more than 10 large
  bombers.
- Only participants and their alliance may read the full report. For foreign combats within scanner range there is already
  an anonymous version with rough fleet sizes (`CombatContact`), and the map can play it (`contactBattle`).
- Position, name and owner of foreign stations are public anyway ([visibility](./scanner-visibility.md)).
- `getRanking` calculates buildings, research, defense and fleet of all players but shows others only the sum. The
  breakdown used to be visible and was removed deliberately.

## Decisions

| Question                    | Proposal                                                                         |
| --------------------------- | -------------------------------------------------------------------------------- |
| What makes a battle large?  | Value of all destroyed ships on both sides, build cost divided by 100.           |
| Which lists?                | Last 7 days and all time, the ten largest each.                                  |
| Public from when?           | 24 hours after the combat.                                                       |
| What becomes public?        | Names, tags, winner, lost ships per side, value, time, whether it was destroyed. |
| What stays secret?          | Loot, integrity, defense value, survivors, exact fleets.                         |
| May spectators play it?     | Yes, with rough fleet sizes. Participants see their full report.                 |
| Do bots count?              | Yes, marked as a bot. Combats only among bots do not appear.                     |
| How often do titles change? | Once a day, at 04:00 UTC.                                                        |
| Do titles bring advantages? | No, only glory.                                                                  |

**Why a gap of 24 hours:** Otherwise the list would be an invitation to raid the weakened loser immediately. One day later
the news is still fresh but the advantage is gone.

**Titles and secrecy, the most important open decision:** A title for the largest fleet reveals who is ahead. The compass
wants exactly that. Proposal: the name is public, the value never, and the daily change prevents a beaten fleet from being
recognized immediately by a lost title. Whoever finds this too much leaves out Grand Admiral and Chief Scientist; the other
titles work without them.

## The titles

| Title               | For                                                       | Source    |
| ------------------- | --------------------------------------------------------- | --------- |
| **Grand Admiral**   | largest fleet                                             | Influence |
| **Chief Scientist** | most research                                             | Influence |
| **Master Builder**  | most buildings and defenses                               | Influence |
| **Warlord**         | highest destroyed value as an attacker in the last 7 days | Combats   |
| **Iron Wall**       | highest destroyed value as a defender in the last 7 days  | Combats   |

- Every title has one holder. On a tie the previous holder keeps it, otherwise the older account wins. Without a value above
  zero it stays vacant.
- Warlord and Iron Wall count only what one destroyed of the opponent, not one's own losses. If an allied fleet stands at the
  defender, the combat counts for the owner of the station.
- If somebody has several titles, the first one in the order of the table stands next to the name, all others in the tooltip.
- All names and texts in the game are English like the rest of the interface.

## Slice 1: store the combat value

- `packages/game-config`: `shipsValue(ships)`, build cost divided by `INFLUENCE_RESOURCES_PER_POINT`. Without the halved fleet
  share of influence: what counts here is what was lost.
- Migration `0043`, four columns in `combat_missions`, all without a value for old combats:
  - `attacker_value_lost` and `defender_value_lost`;
  - `attacker_tag` and `defender_tag`, the alliance tag at the time of the combat.
- `resolveOutboundCombat` writes all four in the same transaction as the result.
- Combat reports show the stored tag; the `known-limit` in `toReport` is dropped. For old combats today's tag still applies,
  distinguished by the missing value.
- No recalculation of old combats: there is no public server yet.

**Red/Green:** Integration test: a combat with losses on both sides stores both values and tags. Leaving an alliance afterwards
does not change them. A fleet that turned back stores no value.

## Slice 2: read the Hall of Fame

- Module `combat`, file `hall-of-fame.ts`, because it owns the table.
- `GET /world/hall-of-fame?period=week|all`, only logged in, at most ten entries.
- Conditions: winner present, total value above zero, arrival at least 24 hours ago, at least one player involved.
- `HallOfFameEntry` in `packages/shared`: rank, combat ID, time, winner, station destroyed and per side name, tag, bot yes/no,
  losses per ship type and lost value. Plus `mayReadReport` for the button from slice 4.
- The schema lists the fields individually and does not extend `CombatReport`. This way a new field in the report can never
  become public by accident.

**Red/Green:** API test as an outsider: the combat is missing after 23 hours and is in the list after 25 hours. The response
contains neither loot, integrity nor fleet size. Order by value, not by number of ships. Bot against bot is missing.

## Slice 3: tab “Hall of Fame”

- Third tab in the “Ranking” window next to Players and Alliances, no new button in the header.
- Switch “This week” and “All time”. Starts with “This week”; if it is empty, a sentence says how to get in.
- One row per battle: rank, attacker against defender with tags, winner highlighted, destroyed value, date. Expanded, the losses
  of both sides with the ship images from the combat report.
- Own battles are marked like the own row in the ranking.

**Check:** In the browser as the tester. Long names with a tag must not break the row. The test combat that exists today is from
before the migration and does not appear; for the view a new one is created and backdated by one day in the development database.

## Slice 4: watch a battle

- “Watch” button on every entry, the same replay as in the combat report.
- **Participants and their alliance** (`mayReadReport`): the client loads the existing full report.
- **Everyone else:** `GET /world/hall-of-fame/:id/battle` returns a `CombatContact` through the existing `toContact`. The server
  checks the same conditions as the list, otherwise 404.
- `BattlePlayer.startReplay` takes a `VisibleCombat` in future instead of only a report. Report and anonymous version thus run
  through the same replay.
- `combatStore.watch` and `BattleReplayBar` follow. For spectators the bar shows names and winner from the entry.

Deliberately accepted: spectators learn the rough fleet size before and after the combat and the rough approach direction. Both are
one day old, and the position of the station is public.

**Red/Green:** API test: an outsider gets the anonymous version without ship types, 404 before the 24 hours have passed. Vitest:
`startReplay` plays both versions. Browser: one replay as a participant and one as a spectator, also with a destroyed station.

## Slice 5: award titles

- Table `title_awards`: `title_key`, `day`, `user_id`, primary key of title and day. The key makes the award happen at most once,
  also after a restart or with two processes. “Holder since” follows from the previous days.
- The module `ranking` owns the table. It needs the combat sums from `combat`; both are on layer 5 today. `ranking` therefore moves
  to layer 6 next to `transport`; `LAYERS` and the table in `services/README.md` change along with it. No other module imports
  `ranking`.
- The influence calculation in `getRanking` is extracted into a function that ranking and titles share. No second calculation.
- The tick in `simulation` awards the titles as soon as there is no row for the day after 04:00 UTC. If the server was down for
  several days, only the current day is awarded.
- So that a day without any holder is not recalculated every second, every title always gets a row, if necessary with an empty
  `user_id`.
- New holder: a logbook entry “You are now Warlord”, for the previous one “Warlord passed to …”. New logbook type `title`.

**Red/Green:** Integration tests: two simultaneous awards result in one row; a tie keeps the holder; a change writes two entries;
without combats Warlord stays vacant; nothing changes any more on the same day.

## Slice 6: show titles

- `GET /world/titles`: title, holder, since when. No values. The client loads the five entries once and again after the daily change;
  this way no other API has to deliver the title along.
- Small component `CommanderTitle` (name → title) in three places: ranking, panel of a foreign station, Hall of Fame.
- Above the ranking one line with all five titles and holders, a click moves to the station.
- Not on the map itself: the text would compete with name and tag there.

**Check:** API test that the response contains no values. Browser: players without, with one and with several titles.

## Order and completion

Two deliveries that are complete individually: slices 1 to 4 the Hall of Fame, slices 5 and 6 the titles. After every slice
`npm run check` and the matching test, at the end of every delivery `npm run verify`. Migrations with schema export.

## Known limits

- Two friendly players can burn ships against each other to get into the list. That costs real resources and brings only glory. Act
  only when it happens.
- The weekly list sorts without an index of its own. With some tens of thousands of combats, one is added.

## Not in this plan

- Awards in tiers, player profile, avatar: the second part of backlog item 4.
- Bounties (backlog item 6).
- Hall of Fame for alliances or whole wars.
- A public landing page with the largest battles. The data fits, but it needs an API without login and is worthwhile only after the
  first deploy.
