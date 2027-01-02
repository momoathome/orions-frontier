# Implementation plan: alliances

Status: implemented, decisions confirmed on 2026-11-30 (see [Decisions](#decisions)). Covered the backlog
items 7 (alliances) and 8 (diplomacy) of that time in the [design compass](./design-compass.md#backlog). Way
of working, test commands and commit rules as in the
[sector plan](./sector-expansion-plan.md#way-of-working-red--green--refactor).

## Goal

Players join forces to warn and defend each other and to hold territory together. The alliance is not a second
economic system but a social layer on top of the existing combat: it makes wars larger, more readable and more
personal. This fits the first pillar (territory and destruction) and the third (every play style counts):
whoever only looks in during the evening survives because active allies react.

## Role models

| Game          | What it does well                                                                                                                                                                                                                                                                                          | What we do not adopt                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Tribal Wars   | Small tribes (25–40 members depending on the world), ready-made roles (duke, diplomat, forum moderator) with rights, internal forum, support troops in members' villages, diplomacy as a list (ally, NAP, enemy) without hard rule effects. Social depth comes from fakes, spies and agreements.           | Freely configurable rights matrix; tribe founder problems with inactivity (support transfers nothing). |
| Travian       | Alliance of up to 60 players, embassy as a requirement, confederacy (max. 3 alliances) and NAP (max. 3), alliance bonuses through resource donations (4 kinds, 5 levels each).                                                                                                                             | Embassy building, donation bonuses (second economic system, rewards size).                             |
| OGame         | ACS: fleets of several players attack together or hold at allies for defense; holding costs fuel, a recall does not refund it. The alliance depot supplies held fleets. Alliance classes with bonuses.                                                                                                     | Joint attack in the first cut, alliance classes, depot.                                                |
| Void Pioneers | Alliance tag `[TAG]` in front of every name (rankings, Hall of Fame, titles), alliance circular, the diplomacy status war lifts the bashing rule, strict push ban for resources, Hall of Fame of the largest battles, bounties, titles. Ban on external tools that give an alliance a real-time advantage. | Bashing rule as a counter (we have none, see question 9).                                              |

Sources: [Void Pioneers, game rules](https://void-pioneers.de/regeln) and landing page;
[InnoGames support on tribe rights](https://support.innogames.com/kb/TribalWars/en_DK/1207);
[Tribal Wars world settings](https://de251.die-staemme.de/page/settings);
[Travian: alliance, confederacy and NAP](https://support.travian.com/de/articles/84-allianz-bundnis-and-nap);
[OGame wiki: ACS](https://ogame.fandom.com/wiki/ACS). The alliance menu of Void Pioneers cannot be viewed
without a login.

## Key questions: what makes a good alliance system?

Every question with our answer. The confirmed basic decisions are also listed under [Decisions](#decisions).

**1. Which player problem does the alliance solve?**
Today everyone is alone against bots and players. Whoever is offline loses stations. The alliance solves three
problems: I learn of a danger in time, somebody can help me, and my victory is seen. Everything in the plan must
contribute to one of these.

**2. What does a member get that a solo player does not have?**
Information and help, no numeric bonuses. Specifically: seeing incoming attacks on members, shared combat
reports, stationing fleets at allies for defense, protection from attacks from the own alliance and, last, the
shared radar, the strongest advantage. No production, research or combat bonuses: they would strengthen large
alliances twice and force solo players to join.

**3. How do we prevent a giant alliance from smothering the server?**
Member limit as a value in `game-config` (at least 20, perhaps without a limit later, see decision A), pacts
without rule effects, no bonuses by size. The alliance ranking shows the average per member next to the sum so
that small strong alliances become visible. Experience from Travian and forums: growing limits and pacts with
rule effects lead to blobs.

**4. How do you get in, and who decides?**
Application by the player or invitation by the alliance; founder or officer accepts. At most one open
application and one membership per player. Invitations and applications expire after 7 days.

**5. How much administration does it need?**
Three fixed ranks instead of a rights matrix:

| Right                                     | Founder | Officer | Member |
| ----------------------------------------- | :-----: | :-----: | :----: |
| Accept applications, invite players       |    ✓    |    ✓    |        |
| Remove members (not officers)             |    ✓    |    ✓    |        |
| Appoint and remove officers               |    ✓    |         |        |
| Profile, description, circular            |    ✓    |    ✓    |        |
| Diplomacy                                 |    ✓    |    ✓    |        |
| Hand over founder role, dissolve alliance |    ✓    |         |        |
| Read and write on the board, leave        |    ✓    |    ✓    |   ✓    |

A rights matrix comes only when players demonstrably need more gradation.

**6. What happens when the founder disappears?**
Tribal Wars shows the problem: an inactive duke blocks the tribe. With us the founder role passes automatically
to the longest-serving officer after 14 days without a login, otherwise to the longest-serving member. If the
founder leaves, they must hand over first; the last member dissolves the alliance when leaving.

**7. How do we prevent abuse by switching?**
After leaving or being removed, a new joining is blocked for 24 hours. Otherwise one jumps into an alliance,
reads along with reports and incoming attacks and leaves again. Shared data is valid only for current members,
and the server filters it by today's membership on every request.

**8. May members attack each other?**
No. `startAttack` rejects targets from the own alliance, bots included, because they use the same service. An
attack that is already flying when both players join the same alliance turns away on arrival without combat. Pact
and NAP remain labels as in Tribal Wars: whoever breaks them breaks a word, not a rule. This keeps the code
small and the diplomacy exciting.

**9. What does war do?**
War is a public declaration with target and counter, not a rule change: the map colors enemy stations, and both
alliances see a war score (destroyed influence, lowered integrity, victories). In Void Pioneers war lifts the
bashing rule; we have no bashing rule, so there is nothing to lift. If we get one, war is the natural exception.

**10. How do you see alliances in the world?**
The tag `[ABC]` (2–5 characters) stands in front of the player name everywhere: map, ranking, combat report,
logbook, player profile. The map colors station names by relation: own, alliance, allied, enemy, neutral. With
this the alliance fulfils the rule “visible result”.

**11. How does the alliance support all play styles?**
The evening player benefits from the defense by allies and the shared situation overview, the active player from
organizing. Support fleets defend without any action by the owner. No obligation to be present, no daily alliance
tasks.

**12. How do members communicate?**
First a board per alliance (persisted, newest 200 posts) and a circular into the logbook of all members. No
real-time chat in the first step; but the board gets WebSocket pushes through the existing `publishUserEvent`.
Private messages (backlog 6) are a plan of their own.

**13. Are there resources between players?**
No, not in the alliance either. Today there is no transport between players (`trip_purpose` knows only mining,
combat and relocation). Moving resources opens the door to pushing through second accounts, which Void Pioneers
has to fight with rules and moderation. Help goes through ships, not through resources.

**14. What do bots do?**
Bots use the same services, so the attack protection within the alliance applies to them automatically. They form small
alliances among themselves and help their members (decision C, see [bot-system.md](./bot-system.md#alliances)). An alliance
consists of players or of bots, never of both; `requireSameKind` guards every way in.

**15. How do we notice that it works?**
In the playtest: share of active players in alliances, number of support fleets, share of attacks that are
repelled by allies, and whether the largest alliance stays below a third of the active players.

## Invariants

- PostgreSQL is the source. A player has at most one membership (`alliance_members.user_id` is the primary key).
  Joining locks the alliance row (`for update`) and counts the members in the same transaction; the limit cannot
  be exceeded even with simultaneous acceptances.
- The server checks rights anew on every action by the current role.
- The server filters shared information (incoming attacks, reports, board) by the current membership. A removal
  withdraws access immediately, also through known UUIDs (`NOT_FOUND`, as with scanner visibility).
- Bots go through the same services and rights.
- Time-based rules (expiry of applications, founder handover, joining block) are evaluated on read or at the next
  action, not per tick. The founder handover runs through the existing due-work query and is idempotent.

## Data model

New tables in `apps/api/src/lib/db/schema/alliances.ts`, migration with the next free number (today `0033`),
schema export.

```text
alliances            id, tag, name, description, created_at
                     unique lower(tag), unique lower(name)
alliance_members     user_id PK → users, alliance_id → alliances, role founder|officer|member,
                     joined_at; index (alliance_id)
alliance_requests    id, alliance_id, user_id, kind application|invitation, message,
                     created_at, expires_at; unique (alliance_id, user_id)
users                + alliance_left_at (for the joining block)
```

Later, per slice: `alliance_posts` (slice 2), `station_garrisons` (slice 4), `alliance_relations` (slice 5),
`alliances.coverage_version` (slice 6).

Services: new folder `apps/api/src/services/alliance/` following `apps/api/src/services/README.md`. Types in
`packages/shared/src/alliance.ts`, values (limit, deadlines, tag length) in `packages/game-config`.

## Slice 1: alliance core

Goal: players can found, join, manage and leave an alliance; the tag is visible everywhere; members do not attack
each other.

**1.1 Founding and profile**

- Red (integration): Founding creates alliance and founder membership in one transaction. Tag and name are unique
  regardless of upper and lower case. Whoever is already a member or in the joining block is rejected.
- Routes: `GET /alliances`, `POST /alliances`, `GET /alliances/:id` (public profile with member list and rank),
  `PATCH /alliances/:id` (tag, name, description), `DELETE /alliances/:id` (dissolve). Influence per member comes
  with slice 3: `ranking` is on layer 5, `alliance` on layer 2.

**1.2 Application and invitation**

- Red (integration): Two officers accept the last free place at the same time; exactly one wins, the other gets an
  error. Accepting deletes all other open requests of the player.
- Red: Expired requests cannot be accepted and no longer appear.
- Routes: `POST /alliances/:id/applications`, `POST /alliances/:id/invitations` (by player name),
  `POST /alliance-requests/:id/accept`, `DELETE /alliance-requests/:id` (decline, withdraw), `GET /me/alliance`
  (membership, rank, open requests, joining block).
- Rank and leaving: `PATCH /alliances/:id/members/:userId` (`role: founder` hands over),
  `DELETE /alliances/:id/members/:userId` (own ID leaves, another's removes).

**1.3 Ranks, removal, leaving, handover**

- Red (unit/integration): the rights table from question 5 as one function
  `canAllianceAction(role, action, targetRole)`; integration tests for removal by an officer, officer against
  officer rejected, the founder cannot leave without a handover, the last member dissolves.
- Red: founder 14 days without a login → at the next read of the alliance the longest-serving officer takes over.
  Evaluated twice at the same time results in exactly one handover.
- “Without a login” is measured by `users.last_seen_at`, which `authenticate` writes at most once a minute. The
  successor is the longest-serving active officer, otherwise the longest-serving active member; if nobody is
  active, the founder stays.

**1.4 No attack within the own alliance**

- Red (integration): `startAttack` on a member of the own alliance is rejected, and so is the forecast. A flying
  attack whose players are in one alliance by now turns away on arrival without combat and creates a logbook entry.
- Green: check in `lockUsersAndCheckProtection` next to the attack protection so that players and bots share it.

**1.5 Tag everywhere**

- `RankingEntry`, station list of the map, combat report and player profile get `allianceTag: string | null`. One
  query per list, no N+1.
- Frontend: alliance page (profile, members, requests) as a window from the top bar. Station names on the map in
  the color of the relation (own, alliance, neutral).
- Logbook: joined, left, removed, rank changed, founder handed over.

## Slice 2: shared situation overview

Goal: members know what is happening to their allies. This is the greatest benefit for little code.

- **Incoming attacks on members:** All members see target, arrival time and attacker (if the defender knows them,
  that is, with Signature Analysis) in an alliance list and as a marker on the map. The same fields as for the
  defender, no more. `docs/scanner-visibility.md` gets a line for this.
- **Shared combat reports:** Reports in which a member is attacker or defender are readable for all current
  members, but only from the time of their own membership (`report.created_at >= joined_at`).
- **Board:** `alliance_posts` (id, alliance_id, user_id, body up to 2,000 characters, created_at), the newest 200
  stay. Officers delete posts of others. Circular as a logbook entry to all members, at most one per hour.
- Red (integration): A removed member immediately gets `NOT_FOUND` for report, attack and board. A new member sees
  no reports from the time before.

## Slice 3: alliance ranking

- `getRanking` groups the same influence by alliance: sum, members, average. Sorted by sum, average as a column of
  its own.
- Later together with backlog 9 (glory): the Hall of Fame shows the tag, largest battle between alliances.

## Slice 4: defense at allies

Goal: a player sends combat ships to a member; they defend there until they are recalled.

- New trip purpose `support` and `support_return`. A row in `station_garrisons` (owner_user_id, home_station_id,
  host_station_id, fleet, status outbound|stationed|returning, trip_id) accompanies the fleet from the launch to
  the landing at home. The ships stay locked in the fleet rows of the home station (`locked_amount`), as with an
  attack.
- Implemented: `POST /stations/:stationId/support`, `GET /me/garrisons`, `POST /garrisons/:id/recall`; the target
  panel shows “Send support” for members, the Defense tab shows garrisons with a recall. If the home station falls,
  the garrison moves to the nearest own station; if the host falls, it flies home.
- Own stations work the same way, also without an alliance: the Defense tab of the station that needs help lists the
  other stations with combat ships ready. This does not count for `allies_defended`. If the home station falls, the
  ships dock at the own station they defend.
- Combat: defense power = station + docked ships + stationed ships, each with the research of the owner. Losses hit
  stationed ships proportionally like docked ones. Today the defense of a ship counts “only at home”; this becomes
  “at home or stationed”.
- Recall at any time, return flight with normal travel time. A fleet still on its way out turns around where it is
  and takes as long as it was out; warp fuel is not refunded. If a player leaves the alliance or is removed, their
  stationed ships fly home automatically (idempotent through the due-work query).
- Stationed ships do not count towards the crew and hangar of the host but towards the influence of their owner.
- Costs: no upkeep, only a warp at departure costs Hydrogenium. `known-limit:` hourly costs for stationing only if
  garrisons turn out to be too cheap.
- Red (integration): attack on a station with a garrison; losses distributed correctly between host and supporter;
  both get the report. Second test: leaving during the outbound flight, the fleet turns back without combat.
- Bots: they help as urgent upkeep, not as a goal (`bot/goals/support.ts`).

## Slice 5: diplomacy

- `alliance_relations` (alliance_a, alliance_b with a < b, kind ally|nap|war, status proposed|active, proposed_by,
  created_at). Pact and NAP need acceptance, war is one-sided and active immediately. Ending is one-sided; war can
  be ended only after 48 hours.
- Effect only in the presentation: map color allied or enemy, diplomacy list in the profile, logbook to all members
  of both sides.
- War score: calculated from the combat reports between both alliances since the beginning of the war (destroyed
  ships, lowered integrity, destroyed stations). No counter table of its own; `combat/war-score.ts` counts over the
  current members (known-limit).
- Limit: at most 3 pacts per alliance (like Travian), NAP and war unlimited. Own pact proposals count, incoming
  ones do not.
- Founder and officers handle diplomacy (right `diplomacy`). Only the members of the two alliances see proposals,
  everyone sees active relations. Implemented: `GET|POST /alliances/:id/relations`,
  `POST .../relations/:relationId/accept`, `DELETE .../relations/:relationId`; map labels in green (pact), yellow
  (NAP), red (war).

## Slice 6: alliance radar

Goal: every member sees what any station of the alliance covers. This is the strongest advantage of an alliance and
therefore comes last, when core, situation overview and defense work in the playtest.

**Finding in the code:** Every visibility check goes through `getUserScannerCoverages(userId)` in
`services/station/scanner-coverage.ts`: map (`/world/chunks`), asteroid detail, mining assignment and preview,
autonomy, combat forecast, stations and bots. The radar is therefore a change in one place, not a second rule.

**6.1 Shared coverage**

- Rule: The coverage of a member is the union of the scanner circles of all stations of all members. Each station
  uses its own scanner level and the Sensor Arrays research of its owner. Today the function takes the research of
  the viewer; this becomes per owner.
- The coverage applies equally to sight and orders, as today within the own station network: a member may mine an
  asteroid that only an ally covers. One path, one rule.
- Personal remain: asteroids outside the coverage revealed by own miners and the research lock for Kyber and
  Astatine (only those with the research see the veins).
- Red (integration): A member sees an asteroid that only an ally's station covers and can assign miners. After the
  removal, detail and assignment immediately return `NOT_FOUND`. A player without an alliance sees exactly the same
  as before.
- `docs/scanner-visibility.md`: extend the rule, remove the item from “Deliberately postponed”.

**6.2 Measuring**

- Today a player has few circles, a full alliance has 20 × stations per member, so easily 60–100.
  `visibleChunkBounds` creates one chunk range per circle and thus one condition per circle in SQL; the point check
  grows with objects × circles.
- Measure before the cache: `GET /world/chunks` and `GET /world/trips` with an alliance of 20 members with 4
  stations each, p95 before and after. Threshold as in the visibility document: above 100 ms p95 is too slow.
- First cheap remedy without a cache: merge overlapping chunk ranges before the query.

**6.3 Cache of the alliance coverage**

- Only the list of circles per alliance is cached, in the memory of the API process, key `allianceId`.
- Validity through a version column `alliances.coverage_version`. Every change of the coverage raises it in the same
  transaction: station founded or destroyed, scanner upgraded, Sensor Arrays researched, member joined, left or
  removed. A request reads the version (one row by primary key) and takes the list from the cache if the version
  matches, otherwise it reloads.
- PostgreSQL thus remains the source, the cache is never outdated even with several API processes, and a permission
  never depends on an old list.
- Risk: a forgotten trigger makes the coverage outdated. Therefore the existing completion paths (construction,
  research, founding, destruction) raise the version through a shared function `touchAllianceCoverage(tx, userId)`,
  and one test per trigger checks that the new circle is visible at the next request.
- `known-limit:` The cache grows with the number of alliances without eviction. An upper limit with LRU only when
  memory demands it.

**Implemented:** `alliance` now lies one layer below `station` (layers 2 and 3) so that the scanner coverage can read
the members. The version comes from the sequence `alliance_coverage_version_seq`. A rolled-back bump is thus never
reused, and the cache cannot hold a list under a valid version. Measurement (20 × 4 stations, 20,000 asteroids):
`GET /world/chunks` 57 ms p95, below the threshold. Merging the chunk ranges is dropped. No miner test for the
assignment: normal asteroids may be mined blind anyway. The test checks debris through the asteroid detail.

## Decisions

Confirmed on 2026-11-30.

- **A. Member limit:** at least 20; playing without any limit is being considered. The limit remains a value in
  `game-config` (`null` = no limit). We start with 20 and raise or lift it after the playtest. Reason: raising is a
  configuration change, a limit introduced later forces alliances to dismiss members. In addition, with the radar the
  costs of every visibility query grow with the number of members.
- **B. Founding:** without a requirement, every player can found immediately.
- **C. Bots:** not in alliances for now. Changed on 2027-01-02: only among themselves, at most 6, without pacts. Players may
  declare war on them; they declare none.
- **D. Attack within the own alliance:** hard lock.
- **E. Joint attack (ACS):** not a feature. Simultaneous arrival of several attacks is player timing.
- **F. Alliance radar:** comes, as the last slice (6) with a cache of the alliance coverage.

## Not in this plan

- Alliance bonuses, alliance research, alliance bank, resource donations or transfers between players.
  Planned exception since 2026-12-29: alliance help, backlog item 17 in the
  [design compass](./design-compass.md#backlog).
- Freely configurable ranks and rights, alliance forum with subforums.
- Real-time chat, private messages (backlog 6, own plan).
- Moving whole stations between alliances, takeover, merging two alliances.
- Bashing rule and vacation mode.
- Joint attack by several players (decision E).
