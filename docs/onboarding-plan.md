# Beginner missions: implementation plan

Status: implemented, first cut from the [spec](./onboarding.md#first-cut): chapters 1 and 2 with
resources and Mole, briefing card with **Show** and **Claim**. Titles and radio voice come later.

## Principle

Progress is derived from the game state on read. Only what has been claimed is stored. The chain is
linear: the current mission is the first one not claimed. Later missions may already be fulfilled; they
can then be claimed one after another immediately.

Rewards go to the player's oldest active station (home station).

## 1. Data: `packages/game-config/src/onboarding.ts`

```ts
export interface OnboardingMission {
  key: OnboardingMissionKey; // 'assign_miner', 'first_delivery', …
  chapter: 1 | 2;
  reward: { resources: ResourceMap; spacecraft?: { key: string; amount: number } };
}
export const ONBOARDING_MISSIONS: readonly OnboardingMission[];
```

- Only data, no conditions: `game-config` knows no game state. The conditions live in the service
  (section 3) and are matched by `key`. A test ensures that every key has a condition.
- The keys as a Zod enum in `packages/shared` (`OnboardingMissionKeySchema`) so that API and frontend use
  the same type.
- Texts (title, reason sentence) and the target of **Show** belong in the frontend, not in the
  configuration; they are pure presentation.
- The rewards are placeholders in the mix of the next step, 150–1k per mission. Mission 4 additionally
  gives `{ key: 'mole', amount: 1 }`, mission 8 the chapter bonus.

## 2. Schema and migration

`apps/api/src/lib/db/schema/user-onboarding.ts`:

```ts
user_onboarding(
  user_id uuid not null references users(id) on delete cascade,
  mission_key varchar(64) not null,
  claimed_at timestamp not null default now(),
  primary key (user_id, mission_key)
)
```

Plus a field `users.onboarding_hidden_at timestamp` for **Hide**.

- Migration `0039_user_onboarding.sql` and schema export in `lib/db/schema/index.ts`.
- The table belongs to the new module `onboarding` (enter it in the data ownership table of the services
  README). `onboarding_hidden_at` stays with `auth` as part of `users`.

## 3. Service `apps/api/src/services/onboarding/`

Layer 5 next to `world`, `mining`, `combat` and `ranking`. Enter it in `LAYERS` in
`.dependency-cruiser.cjs` and in the layer table of the README.

Files:

- `repositories/user-onboarding.ts`: `listClaimedMissions(db, userId)` and
  `insertClaim(tx, userId, key): Promise<boolean>` (`ON CONFLICT DO NOTHING`, reports whether the row is
  new).
- `conditions.ts`: pure functions `(snapshot) => { done: boolean; progress?: [number, number] }` per
  mission. No database access, so that they can be tested individually.
- `snapshot.ts`: `loadOnboardingSnapshot(db, userId)` collects the state only through the `index.ts` of
  the other modules.
- `onboarding.ts`: `getOnboarding(userId)` and `claimOnboardingMission(userId, key)`.

Conditions for chapter 1 and the existing functions that fill the snapshot:

| #   | Mission        | Condition                                                   | Source                                                                  |
| --- | -------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | Assign a Mole  | at least one mining assignment                              | `map.listStationAssignmentsWithAsteroid`                                |
| 2   | First delivery | at least one delivery since the account was created         | `fleet.listMiningDeliveriesSince`                                       |
| 3   | Warehouse 2    | `warehouse` ≥ 2 on any station                              | `station.listBuildingLevelsByStations`                                  |
| 4   | Second Mole    | two assignments with different `asteroidPrimaryResourceKey` | `map.listStationAssignmentsWithAsteroid`                                |
| 5   | First research | one research at level ≥ 1 or in the queue                   | `station.getResearchState`                                              |
| 6   | Shipyard 2     | `shipyard` ≥ 2                                              | as 3                                                                    |
| 7   | Scanner 3      | `scanner` ≥ 3                                               | as 3                                                                    |
| 8   | Defense        | `weapons` ≥ 1 and at least one Merlin, docked or under way  | `research.listUserResearch`, `station.listStationSpacecraftsByStations` |

Missions 1 and 4 count across all stations. A withdrawn miner makes a mission that is already fulfilled
but not claimed open again; this is intended because the card explains the current state.

**Read** (`getOnboarding`): `null` for players who have hidden it. Otherwise the list of all missions with
`claimed`, `done`, `progress`, the current mission and the protection countdown (`protectedUntil` or
`createdAt + 24 h`, calculated as in combat).

**Claim** (`claimOnboardingMission`), everything in one transaction:

1. Lock the user with `auth.findUserForUpdate`. This serializes simultaneous claims of the same player.
   Bots claim in the same way.
2. Check that `key` is the first unclaimed mission and that its condition is met (load the snapshot
   inside `tx`).
3. Lock the home station with `station.findStationForUpdate`. Check free storage space against
   `station.getStationStorageCapacity`; if it is not enough, error `STORAGE_FULL` instead of capping. The
   frontend then shows the warning at the button.
4. `insertClaim`; if it reports `false`, error “already claimed”.
5. `station.creditStationResources`, for mission 4 `station.addDockedSpacecraft` for the Mole.
6. Write a logbook entry at the end of a chapter (new event `onboarding_chapter_completed` in
   `lib/completion-events.ts`, text in the logbook service, `eventId` from user and chapter so that the
   unique index prevents duplicate entries).

After that, resend the station's resources through the realtime connection like the other services.

**Hide**: `hideOnboarding(userId)` sets `onboarding_hidden_at`. There is no function to show it again in
the first cut.

## 4. API

Under `apps/api/src/routes/me/onboarding/`, following the pattern of `routes/me/research/`:

- `GET /me/onboarding` → state from `getOnboarding`.
- `POST /me/onboarding/claims` with `{ missionKey }` → new state plus the credited reward.
- `POST /me/onboarding/hide`.

Request and response schemas as Zod in `packages/shared/src/onboarding.ts`.

## 5. Frontend

New feature folder `apps/frontend/src/features/onboarding/` with `store.ts` (Pinia, like the other
features) and `BriefingCard.vue`.

- The card sits at the top of `SituationPanel.vue` in the overview. It shows chapter, title, the reason
  sentence, the progress, the reward with `CostList` and the buttons **Show**, **Claim** and **Hide**.
- **Show** uses the existing `emit('open', stationId, section)` from `SituationPanel`. The targets stand
  next to the texts in the frontend: `{ kind: 'station', section }` with `section` from `stationSections`
  (`buildings`, `fleet`, `defense`, …) or `{ kind: 'research' }` for the research panel. Mission 1 leads
  to `fleet`, where miners are assigned.
- For mission 8 the card shows the protection countdown and points to the Defense tab.
- **Claim**: On the error `STORAGE_FULL` the button shows “Storage full”. For the flying resources a CSS
  animation from the button to the `TopHud` resource bar is enough; then take over the resources from the
  response. No toast.
- The chapter overview is a `UiModal` with a check mark per mission.
- The store loads the state at the start and after realtime events that can change a condition
  (buildings, research, ships, deliveries). Simply reload for that, no channel of its own.

## 6. Tests

- Unit: `conditions.test.ts` with one fulfilled and one open snapshot per mission; a configuration test
  that every key has a condition and the chapters have no gaps.
- Integration: two simultaneous `claimOnboardingMission` of the same player → exactly one row, resources
  credited only once. In addition: a bot claims in the decision tick, full storage is rejected, a mission
  out of order is rejected.

## 7. Order

1. `game-config` and `shared`: mission list, keys, schemas.
2. Schema, migration, schema export.
3. Service with repository, snapshot, conditions; unit tests.
4. Claiming in the transaction; integration test.
5. Routes.
6. Frontend: store, briefing card, show, claim, hide, chapter overview.
7. `npm run verify`, then a playtest run for the reward values. The guardrail from the spec applies: the
   second station must not slip below about one day.
