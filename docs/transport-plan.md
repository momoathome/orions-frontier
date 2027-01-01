# Implementation plan: resource transports between own stations

Status: phases 1 and 2 implemented on 2026-12-07, phase 3 only a plan (see [Decisions](#decisions) and
[Deviations](#deviations-from-the-plan)).

## Goal

Whoever has several stations moves resources from one to another: surplus of the main station into a young colony, rare corner resources to where
something is being built. A transport is another trip in `spacecraft_trips` with a filled `cargoManifest`; departure, arrival and settlement follow the
pattern of support (`combat/support.ts`) and relocation (`combat/destruction.ts`).

## Decisions

1. **Only own stations.** No allies, no alliance transport.
2. **Cannot be intercepted.** Transports are not combat targets (`known-limit:` at the handler).
3. **Free like all flights.** Only optional warp costs Hydrogenium, as everywhere.
4. **One ship type per transport.** A trip has exactly one `stationSpacecraftId`; mixed cargo fleets would need a table of their own like
   `station_garrisons`. Whoever wants to send Courier and Hauler starts two transports.
5. **Trade between players (phase 3) remains a plan.** It needs a market with escrow and is tackled only after phases 1 and 2.

## Phases

| Phase | Content                                                       | Status      |
| ----- | ------------------------------------------------------------- | ----------- |
| 1     | One-time transport between two own stations                   | implemented |
| 2     | Trade routes: recurring transports, own stations              | implemented |
| 3     | Market between players: offer against counter-offer in escrow | plan only   |

## Deviations from the plan

- **The route table lives in `fleet`**, not in `transport`: The station destruction (`combat`, layer 5) ends the routes of the destroyed station and
  must not import `transport` (layer 6). `spacecraft_trips.route_id` points to the route (`ON DELETE SET NULL`).
- **No waiting states for routes.** If there is nothing above the reserve at home, the freighter flies the round empty and loads whatever is there by
  the next launch. This needs no tick of its own and stays deterministic.
- **No `recallRequestedAmount`.** A route ends immediately; its freighters finish the current round and then stay at home.
- **Routes fly without warp** (like bot flights); only the one-time transport can warp.
- **One logbook entry** (`transport_delivered`, with the remainder flying back), no separate `transport_returned`.
- **Section “Transport” in the Logistics tab**, visible from Colony Logistics: routes with “End route”, transports under way (incoming and outgoing) with
  progress; “Send cargo” opens a modal (one-time or as a route) that offers only visible resources.
- **Bots** (`bot/goals/logistics.ts`, called from `checkUrgentMaintenance`): one Courier from two stations, then surplus (above 70% storage) to a station
  below 30% until both are at half. No goal of its own needed.

## Phase 1

### Ships (`packages/game-config/src/spacecrafts.ts`)

New role `transport` in `SpacecraftRoleSchema` (`packages/shared/src/station-spacecraft.ts`). Not `freighter`: the word stands for wreck classes
(`FreighterClass`, `wreck-gen.ts`).

Transports are worthwhile only from the second station, that is, from `colony_logistics` 1 and Shipyard 4 (like the Settler). Values placed between miners
(Mole 100, Titan 400 cargo) and Settler (2000, later raised to 5000):

| Ship    | Cargo | Speed | Crew | Build time | Requirement                                             | Cost (C / Ti / H / Kyber) |
| ------- | ----- | ----- | ---- | ---------- | ------------------------------------------------------- | ------------------------- |
| Courier | 500   | 100   | 2    | 120        | `colony_logistics` 1, Shipyard 4                        | 200 / 150 / 80 / –        |
| Hauler  | 2000  | 60    | 6    | 480        | `colony_logistics` 1, `cargo_compression` 2, Shipyard 7 | 900 / 800 / 400 / 80      |

Attack 0, defense low (5 / 15). The research `cargo_compression` raises the cargo automatically through `modifiers.cargo`. A level 1 storage holds 5000 per
resource; so one Hauler fills 40%. The values are a starting point for a balance pass, not final.

### Schema and migration

- `trip_purpose` gets `transport` and `transport_return`: `0042_transport_trips.sql` with `ALTER TYPE trip_purpose ADD VALUE …` and
  `--> statement-breakpoint` in between, exactly like `0035_station_garrisons.sql`. Checked: the Drizzle migrator (`postgres-js/migrator`) already runs
  this twice in this form. The new values must not be used in the same migration.
- Adjust `_journal.json` and `lib/db/schema/spacecraft-trips.ts` (enum); no new table.
- `0041` is the ongoing bot work; the number adapts if that changes.

### Game logic (`apps/api/src/services/transport/shipments.ts`)

`startTransport({ userId, stationId, targetStationId, spacecraftKey, amount, cargo, warp, context })` in one transaction, lock order as with
`startSupport`:

1. Lock the origin station: `findOwnedStationForUpdate` (station).
2. Target: `findActiveStation`, must belong to `userId` and be ≠ the origin station.
3. The ship type must have the role `transport`; reserve ships (`reserveSpacecraft`, station).
4. Cargo ≤ `amount × cargo × modifiers.cargo` (`getStationResearchModifiers`), only known resources, amounts > 0, integer.
5. Deduct the cargo: `payStationCosts` (atomic; if the stock is not enough → `AppError`, everything back).
6. Optional warp: `payRequestedWarp(tx, home.id, warpCost(distance, crew, 2))` (both ways, because the return is fixed; as with mining).
7. `insertTrip` with `purpose: 'transport'`, `cargoManifest: cargo`, arrival through `applyTravelSpeed`.

Arrival, hooked into `transport/trip-arrivals.ts`:

- `handleTransportArrival`: lock the target station (`findStationForUpdate`).
  - Target destroyed or no longer the owner's → the whole cargo flies back.
  - Otherwise `creditStationResources` (limited by the storage) and `updateTripCargo(tx, id, credited)`.
  - Always a `transport_return` trip to the origin station; it carries the remainder that did not fit into storage (or `null`). Nothing is lost.
- `handleTransportReturnArrival`: credit the remainder (`creditStationResources`; what is still too much then is lost: `known-limit:`), release ships
  (`releaseSpacecraftClamped`).
- `claimTripArrival` already takes care of exactly-once.
- Origin station destroyed: `relocateTrips` (`destruction.ts`) already brings ships including cargo to the nearest refuge; the branch in `tripGroups`
  correctly falls back to `{ key: groupSize }`.

### API and types

- `POST /stations/:stationId/transports`, template `routes/stations/_stationId/support/post-support.ts`; Zod schema in `packages/shared`.
- Add both values to `WorldTripPurposeSchema` (`packages/shared/src/world.ts`).
- `getActiveUserTrips` (`transport/trips.ts`) already returns transports including `cargoManifest`, because both stations belong to the player. No new
  read route needed.

### Visibility (`services/world/world.ts`)

- `projectTrip`: Inside the scanner, others see ship type and number, outside only a point (already applies to all trips). The cargo goes only to the
  owner; `world.ts` does not pass `cargoManifest` on to others today. Secure this with a test during the implementation.

### Logbook, events, playtest

- Logbook: `transport_delivered` (delivered, sent back) and `transport_returned` (remainder back, possibly lost).
- `completion-events.ts`: `transport_delivered` for playtest statistics.
- `tools/playtest/invariant-queries.ts`: include the trips `transport` and `transport_return` as lock holders, like `relocate` (`stationSpacecraftId`,
  `groupSize`). Otherwise the invariant reports locked ships without a holder.

### Frontend

- `features/fleet` (shipyard, fleet): new ships appear through the config; the role filter shows `transport` automatically. Images for Courier and Hauler
  are still missing (use placeholders).
- New feature `features/transport` (enter it in `apps/frontend/src/README.md`): `SendTransportModal.vue`: target station from
  `stationStore.state.stations` (without the current one), ship type and number (`ShipAmountRow`), cargo per resource with a load bar, `WarpOption`,
  flight time as in `LaunchFleetModal.vue`.
- Entry: button “Send cargo” in the `LogisticsTab` (`features/mining`) of the origin station; only visible from two stations and with a transport ship
  ready.
- `LogisticsTab` → “Arriving”: today it knows only mining return flights (`shared/mining-income.ts`). Add arriving transports from the trips of the
  overview store.
- `features/map/world/TripLayer.ts` → `PURPOSE_COLOR` (the type enforces new entries) and `features/overview/store.ts` → label (“Cargo en route”,
  “Freighter returning”).

### Bots (`services/bot/goals/economy.ts`)

Bots with several stations send surplus (above 70% storage) to the station that lacks resources for its next goal. Same `startTransport`, same rules.
Smallest step: only after the player tests, as a goal of its own with a behavior test.

### Tests (`apps/api/test/integration/transport.behavior.test.ts`)

- Two simultaneous transports above the stock → exactly one succeeds, the stock is never negative.
- The target belongs to another player (also an ally) → rejected.
- Full target storage → the remainder flies back, the sum of credit and remainder = cargo.
- Target destroyed during the flight → the full cargo turns back.
- Arrival is settled twice → only one credit.
- Then `npm run check`, the test itself, then `npm run verify`.

## Phase 2: trade routes

- Table `transport_routes` (module `fleet`): origin station, target station, resource, reserve (`keep_amount`), ship type, number.
- On `transport_return` the next flight starts as long as the route exists; it loads the stock above the reserve, at most the cargo of the freighters.
- `POST /stations/:stationId/transport-routes`, `GET /me/transport-routes`, `DELETE /transport-routes/:id`.
- Only own stations, as in phase 1.

## Phase 3: market between players (plan only)

- Table `trade_offers`: provider, station, gives A, wants B, expiry.
- Escrow: A is deducted when the offer is created; whoever accepts pays B immediately. Both goods travel as a transport so that the distance counts.
- Open: protection against moving resources through second accounts (rate limits for the exchange price, a fee, a minimum account age), visibility of the
  offers (scanner range or worldwide), whether allies get a discount.
