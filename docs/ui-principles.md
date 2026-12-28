# UI principles

Status: target picture and rules for reworking the player UI. New or changed views are measured
against these rules.

## Problem

The UI follows the interaction of an RTS: select first, then see information. But an idle game is
played in check-ins (see the session rhythm in the [design compass](./design-compass.md)). Whoever
comes back sees almost nothing about stations, fleet and resources without a selection. With a
selection, everything is spread over eight tabs in type of 7–10px.

Every screen must answer three questions:

1. **What happened** while I was away?
2. **What is running now**, and when will it be done?
3. **What should I decide now?**

The asteroid panel (next event, next delivery, exhaustion in hours) already answers this today and is
the model for all other views.

## Rules

| #   | Rule                                                                                                                                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | **Readability.** Body text at least 13px, labels at least 11px, numbers that matter for play at least 14px. Nothing below 11px.                                                                                  |
| R2  | **The situation without a click.** Whatever needs attention (queue finished, ships idle, storage almost full, attack) is visible without a selection.                                                            |
| R3  | **Time instead of state.** Everything tied to time shows a countdown or progress: "done in 4:12" instead of "active".                                                                                            |
| R4  | **Locks explain themselves.** Instead of "Insufficient resources": what is missing and when it will be enough ("−120 Carbon · in ~20 min").                                                                      |
| R5  | **Emptiness is a task.** An empty state says why it is empty and offers the next action. A missing requirement is stated once at the top.                                                                        |
| R6  | **The right level.** Account-wide things (ranking, logbook, warnings) do not belong in the panel of one station.                                                                                                 |
| R7  | **The map only for spatial things.** The map shows where something is; panels and lists show what it is and what you can do.                                                                                     |
| R8  | **One vocabulary.** One card shape, one row shape, fixed colors for resources and states (outbound, mining, returning, warning, danger).                                                                         |
| R9  | **Events give feedback.** A completed event shows its result visibly on the object, no toasts, and a logbook entry that jumps there. The only exception: the full-screen moment when an achievement is unlocked. |
| R10 | **Space by importance.** No half-empty areas; the map always stays completely visible.                                                                                                                           |

## Target picture (desktop)

```
┌─ Resources: value · rate/h · storage bar ──── Logbook · Ranking #17 ─────────── 🔔3 ┐
├──────────────┬──────────────────────────────────────────────┬────────────────────────┤
│ SITUATION    │                                              │ DETAIL (selection)     │
│ ⚠ 3 Mole idle│                                              │ Station / asteroid /   │
│ ⚠ Storage 92%│                    MAP                       │ ship: what is running, │
│ Stations     │                                              │ when is it done, what  │
│  Alpha ▓▓░ 2m│                                              │ can I do               │
│ Operations   │                                              │                        │
│  Mining 1:15 │                                              │                        │
│  Build  4:12 │                                              │                        │
└──────────────┴──────────────────────────────────────────────┴────────────────────────┘
```

- **Top bar:** resources of the selected station, larger, with rate per hour and storage level.
  Logbook and ranking open account-wide overlays; the bell counts unread events.
- **Situation overview (left, always visible):** warnings first, then every station with its queue and
  the next completion time, then running operations with a countdown, sorted by completion. A click
  selects the object on the map and opens the detail panel.
- **Map (center):** is never covered by a panel.
- **Detail panel (right):** replaces the bottom station panel. The station areas remain Buildings,
  Fleet, Logistics, Frontier and Defense. Research is account-wide and opens as a graph from the top
  bar.

## What follows for each area

- **Buildings:** grid of cards at full width. Every card shows the effect now → next level, the costs
  with missing resources in red, the build time and the upgrade right on the card. What is affordable
  is highlighted (R4, R10).
- **Fleet:** what the ship is for, where the ships are right now (idle, on the way, at asteroid X), a
  comparison of the types instead of single bars without a reference.
- **Logistics:** mostly merges into the situation overview; the panel keeps the detail view.
- **Frontier:** one line "Explorer needed → Shipyard" instead of "no ship available" in every row (R5).
- **Logbook:** feed with icons, grouped by "since your last visit"; entries jump to the object (R9).
- **Ranking:** your own rank in large type, neighbors ±3, the composition of your own Influence.
  Players need a display name; today generated `user-<uuid>` names appear.
- **Research:** graph with a detail panel; blockers as chips that jump to the missing building (R3,
  R4).

## Data available

As of 2026-10-29. Apart from `auth` the frontend has no store; every component loads for itself.

Available account-wide:

- `GET /stations` – your own stations with integrity.
- `GET /me/trips` – all running trips. Miners at work are in the `mining_return` trip whose departure
  lies in the future; `getMiningTripPhase` from `shared` returns the phase.
- `GET /me/world-missions`, `GET /me/combats` (contains incoming attacks), `GET /me/logbook`,
  `GET /world/ranking`.
- WebSocket: `building_upgrade_completed`, `spacecraft_build_completed`, `defense_upgrade_completed`,
  `world_mission_completed`, `incoming_attack`, `resources_updated`, `mining_tick_completed`.

Only per station, so one request for each station:

- `GET /me/resources?stationId=` – stock, rate of the last hour, storage capacity.
- `GET /stations/:id/buildings` – `upgradeEndsAt` per building.
- `GET /stations/:id/spacecrafts` – `amount` and `lockedAmount` (idle = the difference), `buildOrders`
  with `endsAt`, hangar.

Consequences:

- The situation overview can be built with the existing endpoints but costs 3 requests per station.
  With several stations an account-wide overview endpoint pays off; introduce it only when this
  becomes noticeable.
- The queue display in the station panel only counts when the Buildings or Fleet tab has been loaded.
  Otherwise it shows "0 active" although something is being built.
- `/me/resources` is loaded separately by four components. One shared store for stations, resources
  and queues is the precondition for the situation overview.

## Order

1. **Type and spacing scale** (R1): define the scale, replace `text-[7px]` to `text-[10px]`.
2. **Shared store** for stations, resources, queues and trips, fed by the WebSocket events.
3. **Situation overview on the left** (R2, R3).
4. **Ranking and logbook into the top bar**, detail panel to the right (R6, R10).
5. **Buildings and fleet** redone according to R4 and R5.
6. **Logbook as a feed** (R9), display names in the ranking, then research.
