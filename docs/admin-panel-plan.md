# Admin panel

Status (2026-12-29): all slices are built. The deviations [in slices 1 and 2](#deviations-in-slices-1-and-2), [in slices 3 and
4](#deviations-in-slices-3-and-4) and [in slices 5 to 7](#deviations-in-slices-5-to-7) list where the built part differs from the
plan.

## Goal

The operator sees in one place how the game is doing, where players get stuck and what happened to a single player, and can act
on it. Two views on the same data: **everyone** (sums, rates, distributions) and **one player** (state and history). Every number
about everyone leads to the players behind it.

## Structure

An own page at `/admin`, not a window on the map. Five areas in a fixed side bar, each answers one question:

| Area            | Question                          | Content                                                              |
| --------------- | --------------------------------- | -------------------------------------------------------------------- |
| **Overview**    | How is the game doing?            | Key figures, return rate, beginner missions, what needs attention    |
| **Players**     | Who plays, and how is this one?   | Searchable list, and a page per player                               |
| **Balancing**   | Are the rules right?              | Economy, research, combat and feature use over all players           |
| **World, bots** | What is going on in the universe? | Bots with goal and last action, sectors, wrecks, stuck trips         |
| **Feedback**    | What do players say?              | Messages from the feedback button, later reports of private messages |

One filter bar for Overview and Balancing: period (7, 30, 90 days) and players or bots. Bots never count as players.

### Overview

```text
New players   Active today   Active in 7 days   Closed accounts     each with the change to the period before
------------------------------------------------------------------------------------------------------------
Universe now: flights | asteroids mined / total | unlocked sectors      split into players and bots
------------------------------------------------------------------------------------------------------------
Active players per day (line)              | Return rate per signup week (table: day 1, 7, 30)
Beginner missions (bars: done / skipped)   | Needs attention: open feedback, stuck trips
```

- **Return rate:** from `activity_totals`, so pruned days and deleted accounts stay in it.
- **Beginner missions:** share of the players of the period who claimed each mission, skipped ones apart, and the median time to
  get there. The largest drop is marked.
- **Small numbers:** Below 50 players a rate always shows its counts ("3 of 8"), because the percentage alone misleads.

### Players

- **List:** name, signup, last visit, active days, Influence, stations, alliance, current beginner mission. Search by name or
  email, sort by every column. Ready filters: new this week, gone for 7 days, stuck in the beginner missions, attacked and gone.
- **One player,** head with status and key figures, below four tabs:

| Tab          | Content                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------- |
| **Progress** | Active days of the last 90 days as a calendar, beginner missions with times, achievements          |
| **Empire**   | Stations with resources, buildings, fleet and queue, research, trips under way, link to the map    |
| **History**  | Logbook and combats in one list by time, filter by type; answers "what was the last thing before?" |
| **Account**  | Email, alliance, notifications on or off, the player's feedback, and the actions                   |

### Balancing

- **Economy:** resources held, storage fill and mining per day, as median and spread, not only the average.
- **Progress:** Influence, research and stations by days since signup, next to the values of the bots.
- **Combat:** attacks, win rate, losses, destroyed stations, and how many of the attacked came back within 7 days.
- **Feature use:** share of active players with transport, combat, alliance, colony, expedition and warp.

Every bar and row opens the player list with the matching filter.

### World, bots

Live figures of the universe. Every figure is split into **players and bots**, because the bots carry most of the world early on.

| Group         | Figures                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------- |
| **Flights**   | Flights and ships under way by kind: mining, transport, attack, support, expedition, colonization; out or back |
| **Asteroids** | Total and per size, mined right now by players, by bots, by both, untouched; reserves left of the start        |
| **Salvage**   | Debris, freighters, ruins and megastructures, and how many are being worked                                    |
| **Miners**    | Assigned ships and the resource they mine                                                                      |
| **Sectors**   | Unlocked sectors, new ones per week, free and taken station slots, stations per sector                         |
| **Stations**  | Active and destroyed, attacks under way, stationed fleets                                                      |
| **Bots**      | Profile, goal, last action with reason, blocked how often                                                      |
| **Problems**  | Trips and missions that keep failing to settle                                                                 |

- "Mined" counts asteroids with an assignment, not flights: a group belongs to its asteroid also on the way home. An asteroid that
  both work counts under "both", so the parts add up to the total.
- An asteroid mined out is deleted, so the tables know only what is left. `daily_stats` therefore counts the asteroids and units
  that disappear, from the day it exists; "reserves left" covers the asteroids that still stand.
- A click on a kind of flight or on a sector opens the list behind it, with owner, origin, target and arrival.
- The totals also go into `daily_stats`, so the growth of the world is visible later.

## Actions

The panel reads first; actions come in their own slice. All of them go into a log (`admin_actions`: who, whom,
what, when). None asks for a reason or for the admin password again (decided on 2027-01-01): the panel already needs the admin login.
Reasons of earlier actions stay in the log. Known limit: the login token lives in `localStorage` for seven days, so whoever has it can
also lock accounts. Lift it by asking for the password again once more people are admins.

- Lock and unlock an account. This needs a status of its own: `inactive` already means deleted.
- Send the link for a new password.
- Rename a player whose name is not acceptable.

**Interventions in the game state are allowed** (changed on 2027-01-01), because running the game sometimes needs them. Until then this
plan ruled them out. Each one is an action of its own with the rules above, runs on the server with the locks and checks of the game,
and is built only when there is a need for it. There is no free editing of values.

- Rename and move a station: built as described in [admin-station-actions-plan.md](./admin-station-actions-plan.md).
- Change name, description, members and founder of an alliance, or disband it: built as described in
  [admin-alliance-actions-plan.md](./admin-alliance-actions-plan.md).
- Grant resources and ships, and announcements to all players: built as described in
  [admin-grants-and-announcements-plan.md](./admin-grants-and-announcements-plan.md).

- The whole log in one place, and repairing flights that fail to settle: built as described in
  [admin-log-and-flights-plan.md](./admin-log-and-flights-plan.md).
- Answers to feedback in the game instead of by mail: built as described in
  [feedback-answers-plan.md](./feedback-answers-plan.md).
- Version, last backup, errors and whether the simulation is on time: built as described in
  [admin-server-plan.md](./admin-server-plan.md).
- Notes about a player: built as described in [player-notes-plan.md](./player-notes-plan.md).

Still not: logging in as a player. The operator would act in their name and could read their private messages.

## Privacy

- **Private messages and alliance posts never appear,** not even their number per partner. Later, a report by a player shows exactly
  the reported message.
- The email address appears only on the page of one player, not in the list.
- Nothing is exported and nothing goes to another service.
- The privacy page has to say, before slice 2 goes live, that the operator can look at a single account for support, against abuse
  and to improve the game, and before slice 3 what happens with feedback.

## Technology

- **Server:** Module `admin` in layer 8. It owns `admin_actions` and `daily_stats`, and gets everything else through the
  `index.ts` of the owning modules, as the rules in `services/README.md` demand. New reads are aggregates in the repositories of
  the owners.
- **Access:** The panel is not public. One hook `authenticateAdmin` guards all routes under `/admin` on the server; the two
  existing routes drop their own check, and API tokens stay locked out. For everybody else `/admin` shows the normal 404 page, and
  nothing links to it. The routes disappear from the public API docs, which list the two existing ones today. The page's code can
  still be downloaded like any script, so it contains no data and no secrets.
- **History:** Most figures can be computed from existing tables. Stocks cannot: nobody knows tomorrow how full the storages were
  today. A row per day in `daily_stats` keeps the sums without names, written once per day (`ON CONFLICT DO NOTHING`).
- **Load:** The API shares a small server with the database. Aggregates are cached for five minutes, lists have pages, and the
  history of a player loads per tab.
- **Frontend:** Feature `admin` as an own chunk, so players do not load it. Charts are plain SVG, two forms (line, bars) are enough
  and need no new dependency. Built for the desktop.

## Weekly report

The overview with the period of 7 days **is** the weekly report. A command with the same numbers would be a second path to maintain,
so the proposal is to leave it out.

## Slices

Each one can go live alone.

1. **Foundation and overview (done):** page, access, `daily_stats` including the totals of the world, key figures, return rate, beginner
   missions, and a row with flights, mined asteroids and unlocked sectors.
2. **Players (done):** list, filters and the page of one player, reading only.
3. **Feedback (done):** button in the game (free text, optional "may we ask back?"), rate limit, area in the panel with open and done.
4. **Balancing (done):** the four groups, with the jump into the player list.
5. **World and bots (done):** the live figures with their lists, goals and last actions of the bots. The wreck menu of the map stays where
   it is.
6. **Actions (done):** lock, password link, rename, with the log.
7. **Visitors (done):** how many visitors of the public pages sign up, with a counter of our own (`page_visits`) and no cookies.

Slices 1 to 3 are enough for the first test with 5 to 10 players.

## Added later

- **Orion Relay** (`/admin/contracts`): trial run of the [daily contracts](./daily-contracts.md#balancing-and-testing). It shows what the
  players of the last 7 days would be offered; nothing is stored.

## Deviations in slices 1 and 2

- **No switch "players or bots" in the overview.** Bots have no active days, signups or closed accounts, so most of it would be
  empty. "Universe now" shows both side by side. Balancing can add the switch to the same bar.
- **Unlocked sectors are split by whose stations stand in them,** because nobody stored who unlocked a sector.
- **The admin's own account counts as a player** in every figure and list (changed on 2026-12-30), because the operator plays with
  it. It has a page like every player, but no account actions; its stations and its alliance can be
  changed. Its active days count only from this change on.
- **Mined-out asteroids have a table of their own,** `mined_out_asteroids` in `map`: the settlement runs below the module `admin`.
  `daily_stats` stores its running totals.
- **`daily_stats` keeps its sums as jsonb,** so later slices add figures without a migration.
- **The return rate always shows 13 weeks,** and "day 7" means active on exactly that day.
- **"Stuck in the beginner missions"** means 3 days without a claim, players who left included.
- **"Attacked and gone"** means gone for 7 days with a battle at one of their stations within 7 days of the last visit.
- **Stuck trips** appear from 10 failed settlements on, the limit at which the log asks for a repair.
- **Closed accounts** are not in the list and have no page: their data is deleted, only the count remains.
- **The history is the logbook** with side, opponent and stations added to combats. Attacks still flying are in the Empire tab.
- **Offers of pacts are hidden as well as circulars,** because the existing filter for tools does both.

## Deviations in slices 3 and 4

- **Feedback has a module of its own in layer 1,** not in `admin`: deleting an account runs in layer 6 and may not call layer 8.
- **Feedback is deleted with the account,** because the text itself can say who wrote it. Until then it has no end.
- **"May we ask back?" means by email.** The operator writes from their own mailbox; the panel sends nothing.
- **The button stands in the top bar and below the form that founds a station,** which is all a player without a station sees. The
  labels of the whole button group show from 1920 px instead of 1680, because five resources lost their capacity in between.
- **5 messages per account and hour,** counted in memory like every limit here, so a restart resets it.
- **Balancing counts only players active in the period,** otherwise those who left pull every median towards 0. All bots count.
  Combat counts every battle, whoever fought it.
- **Bot rows open nothing,** because Balancing was built before the list of bots.
- **An economy row opens the players with a full storage,** since a median has no players of its own. Full is 95% at one station.
- **Progress compares players of different ages as of now,** not the same players over time: past Influence is not stored. The
  daily rows collect it from now on. In a row, who counts as active, mining, battles and the use of transports, attacks,
  expeditions and warp cover the 7 whole days before it. Coming back judges the attacks of 15 to 9 days before it. Stocks, full
  storages, Influence, research, stations, alliance and colony are as of the writing.
- **"Came back within 7 days" judges attacks whose seven days are over,** for the 7-day view those of the week before. A visit later
  on the day of the attack does not count. Closed accounts are only counted, because their active days are deleted.
- **Alliance and colony are as of now,** the other features in the period.

## Deviations in slices 5 to 7

- **The figures are cached for five minutes, the lists are fresh,** so they can differ slightly; the page says so.
- **"The resource they mine" is shown as current loads,** because one group mines several resources at once.
- **"Blocked how often" is "blocked in a row",** the only count that is stored.
- **A sector opens its stations and the flights from and to it.** Only flights have owner, origin, target and arrival.
- **Problems start at the first failed settlement here,** at the tenth on the overview, which only warns when a repair is needed.
- **The lock is the existing status `banned`.** It closes the account but not the world: work under way goes on, and the stations can
  be attacked.
- **The player is not told automatically** about a lock or a new name; the window reminds the operator to write.
- **Unlocking revives logins and API tokens** from before the lock. After a stolen account the password link is the right step.
- **`admin_actions` belongs to `auth`,** not to `admin`: deleting an account runs in layer 6 and may not call layer 8.
- **The log of a player is deleted with the account,** also from the area “Log”. A locked player can delete the account after
  writing to the operator, who unlocks it for that.
- **Visitors are page loads, not people,** counted by an own small table instead of a tool. The share of signups is a lower
  estimate, good for comparing weeks. Registration counts as a first page only.

## Checks

- Integration: the public API docs name no route under `/admin`.
- Integration: every route under `/admin` rejects players, API tokens and requests without login; one test walks over all of them,
  so a new route cannot forget it.
- Integration: figures of a small world with known players, bots, a deleted and a skipped case.
- Integration: two processes write one `daily_stats` row per day.
- Browser: in a throwaway instance with an admin account, because the dev database allows only `tester@dev.test`.

## Known limits

- Activity counts from the day this version goes live; earlier days do not exist.
- Beginner missions claimed before the column existed do not say whether they were skipped.
- "Active in 7 days" counts distinct players and loses those who closed their account since.
- Accounts closed before slice 1 went live have no reliable closing date.
- Beginner missions leave out closed accounts, because their claims are deleted.
- The list computes all players in memory, at most once in five minutes. With thousands of players it needs a stored Influence.
- In the first weeks "active in the period" covers only the days since counting began.
- Mining per day reads every mining trip of the period; it needs daily sums per account once the 90 days are slow.
- The player list and Balancing are cached separately, so their numbers can differ for a few minutes.
- Expeditions and colony ships do not store whether they fly at warp, so they are missing in that share.
- Withdrawing the consent to be asked back and deleting a single message on request need SQL by hand, both in `feedback`:
  `may_ask_back = false`, or delete the row.
- Reloads and players without a stored login count as visits; ad blockers and browsers without JavaScript are missing, and someone
  with many addresses can inflate the count.
- Closing the sockets at a lock works within one API process, like all live events.
- The world figures scan all standing asteroids, at most once in five minutes.
- A page of the flight list reads all pages before it.
