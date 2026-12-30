# Implementation plan: return report

Status: implemented on 2026-12-29. Backlog item 15 in the [design compass](./design-compass.md#backlog).

## Goal

Whoever comes back sees at a glance what the absence brought and where to go next. This answers the first question of
the [UI principles](./ui-principles.md): what happened while I was away?

Before, “Since your last visit” listed the five newest logbook entries. Deliveries were missing, because they are not in
the logbook, and so was everything lost to full storage.

## Decisions

| Question                     | Decision                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| What counts as an absence?   | At least 30 minutes without a request of the game. The active play style looks in every 10–30 minutes.      |
| Who measures it?             | The server, so that it is right on every device. An API token does not count as a visit, as before.         |
| How often does it appear?    | Once per absence and browser. If nothing happened, not at all.                                              |
| What does it show?           | Attacks, delivered and looted resources, losses to full storage, what stalled, what was finished.           |
| Where do the buttons lead?   | Combat report, Warehouse of the station that lost most, buildings, fleet, defense, frontier or research.    |
| What is left to the logbook? | Automatic miner assignments, warp hints, transports between own stations, alliance events and achievements. |

## Technology

- **Absence:** `users.away_since` and `users.away_until`. `markUserSeen` sets them when the last request was at least 30
  minutes ago. They stay until the next absence, so a reload shows the same report.
- **Losses:** `spacecraft_trips.cargo_lost` keeps what did not fit into storage on delivery. Trips from before the migration
  have none and count as no loss.
- **`GET /me/away-report`** in the new folder `services/absence` (layer 2): sums the trips that arrived in the period and lists
  the matching logbook entries. `null` without an absence or without news. Login only, no API tokens.
- **Frontend:** `overview/away-report.ts` groups the entries into rows with a target, `AwaySummary.vue` shows them.

## Limits

- A game tab in the background marks its requests (`x-in-background`), and they do not count as a visit; the report appears when
  the player comes back to the tab. A tab that stays in sight counts as being there, even if nobody sits in front of it.
- The last request is known to within one minute, so the period can begin up to one minute too early.
- At most the 200 newest entries are listed. The sums of resources are always complete.

## Tests

- **Integration:** period and threshold, sums per station, loss when storage is full, only own data, no report without news.
- **Unit:** grouping into rows and targets.
