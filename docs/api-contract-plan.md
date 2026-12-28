# Implementation plan: API contract and OpenAPI docs

Backlog item 3. The goal is **response schemas for all routes**. The OpenAPI docs come out of that as a
by-product. The contract should stand in one place for server, frontend and docs.

## Guideline: the backend leads

The contract describes what the backend **actually delivers today**, not what a type claims or the
frontend expects.

- Type lies are corrected so that the type matches the response. A type that claims something other than
  what goes over the wire is adjusted, not the response.
- Types rebuilt by hand in the frontend are replaced by the types from the contract. If the frontend
  expects a field that is not delivered, the frontend is adjusted.
- Exception: a response is clearly wrong, for example an inconsistent error format or a private field that
  must not go out. Then the backend is corrected in the same slice, and the plan names it explicitly.

## Goal

- Every route declares its response per status code with a Zod schema. The server outputs only fields that
  are in the schema. If a response does not match the schema, that is an error and not silent drift.
- The response types used by API services and frontend are derived from exactly these schemas.
- `GET /api/docs` shows readable OpenAPI 3.1 docs of all routes with auth, parameters, bodies, responses,
  errors and reusable components.

## Inventory (as of 2026-11-30, verified)

### Tools and serializer

- `fastify-type-provider-zod` 7.0.0 and Zod 4.6.7 are installed. `validatorCompiler` and
  `serializerCompiler` are set in `app.ts`. The library ships `jsonSchemaTransform` and
  `jsonSchemaTransformObject` for `@fastify/swagger`.
- The serializer calls `safeEncode(schema, data)`. Checked locally:
  - Surplus fields are removed.
  - A wrong type throws `ResponseSerializationError`. The error handler turns it into a 500 and logs it.
  - `Date` is encoded as an ISO string.

### Routes

43 routes. All of them check parameters, query and body with Zod, none has a response schema.

| Area        | Number | Routes                                                                                                                                                                                    |
| ----------- | -----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth`      |      3 | `GET me`, `POST login`, `POST register` (201)                                                                                                                                             |
| `world`     |      6 | `GET chunks`, `trips`, `sectors`, `spawn-slots`, `frontier`, `ranking`                                                                                                                    |
| `stations`  |     17 | List, founding (201), buildings, defense, spacecraft, mining assignments, upgrades (200), build orders (202), cancellations (204), attack (201), forecast, expedition (201), colony (201) |
| `asteroids` |      4 | Detail, mining preview, assignment (201), recall (202)                                                                                                                                    |
| `me`        |     10 | Resources, trips, logbook, combat reports (list and detail), world missions, research (state, start with 202, cancel with 204, queue cancel with 204)                                     |
| `admin`     |      2 | `GET wrecks`, `POST sectors`                                                                                                                                                              |
| `health`    |      1 | 200 or 503                                                                                                                                                                                |

### Types on the wire

The entire integration suite (179 tests, all green) ran with a temporary hook that reported every `Date`
in responses. Result:

- **Type lie 1, the only one with times:** `AuthenticatedUser.createdAt` and `updatedAt` leave
  `toAuthenticatedUser` as `Date`. On the wire they are ISO strings, but the frontend gets them typed as
  `Date`. Affected are `GET /auth/me`, `POST /auth/login` and `POST /auth/register`.
- All other routes that were hit already deliver times as strings. For the 20 untested routes only the
  coverage in slice 1 settles this.

The Drizzle columns all return `Date` (no `mode: 'string'`). Every new mapping in a service must therefore
convert, and from now on the schema enforces it.

### Response types outside `shared`

Most services return `shared` types (`Station`, `Ranking`, `FrontierResponse`, `SectorMapResponse`, …).
Two response types exist only in the API package:

- `StationMiningAssignment` in `services/mining/assignment.ts`
- `AdminWreck` in `services/map/admin-wrecks.ts`

Some routes build their response object without a type of its own, such as `{ stationId, buildings,
buildSlots }`, `{ stationId, upgrades }`, `{ resources, rates, storageCapacity }` and `{ asteroids,
stations }`.

### Types rebuilt by hand in the frontend

These types duplicate the contract and partly deviate:

| Frontend                                                                      | Backend delivers                                                                  |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `MiningAssignment` (`station/store.ts`): four fields                          | `StationMiningAssignment`: far more, including `id`, spacecraft, remaining amount |
| `WorldChunk` (`map/world/ChunkStreamer.ts`)                                   | `{ asteroids, stations }` without a type                                          |
| `AdminWreck` (`map/AdminMenu.vue`)                                            | `AdminWreck` in the API package                                                   |
| `{ upgrades }` inline (`combat/DefenseTab.vue`)                               | `{ stationId, upgrades }`                                                         |
| `{ buildings; buildSlots }` and `{ assignments }` inline (`station/store.ts`) | `{ stationId, buildings, buildSlots }` and `{ assignments }`                      |
| `errorBodySchema` (`shared/api/api-client.ts`) accepts two error shapes       | two shapes, see below                                                             |

`StationDetail` in the store is not a response type but state from several responses. It stays, but its
fields come from the contract.

### Inconsistent error responses

The error handler sends `{ error: { code, message, details? } }`. Three routes send `{ message }`
themselves instead:

- `GET /asteroids/:id` (404)
- `GET /asteroids/:id/mining-preview` (400 and 404, from `services/mining/preview.ts`)
- `DELETE /asteroids/:id/assignments/:assignmentId` (404)

Here the backend is wrong and is adjusted: these routes throw `AppError`. The frontend reads `message` from
both shapes today, so no caller loses a message.

### Test coverage over HTTP

The suite calls 23 of the 43 routes over HTTP. Without an HTTP test are:

- `GET /health`
- `GET /stations`
- `GET /stations/:id/buildings`, `defense`, `mining-assignments`, `spacecrafts`
- `POST /stations/:id/spacecrafts` (build order), `POST …/defense/:key/upgrade`
- `DELETE …/buildings/:key/upgrade`, `DELETE …/defense/:key/upgrade`
- `POST /stations/:id/expeditions`, `POST /stations/:id/colonies`
- `DELETE /asteroids/:id/assignments/:assignmentId`
- `GET /me/research`, `POST /me/research/:key`, `DELETE /me/research/:key`
- `GET /me/combats/:id`, `GET /me/world-missions`
- `GET /world/frontier`, `GET /world/trips`

Behavior tests check their services directly. But a schema error would only show up there in production as a 500. Slice 1 closes this gap before the first schema becomes strict.

### Other findings

- **Visibility data:** `VisibleAsteroid.scanned`, `VisibleStation.integrity` and `RadarContact.signature`
  carry scanner-dependent fields. The union `VisibleWorldMovement` of `own_trip` and `radar_contact` is
  distinguished by `kind`.
- **CSP:** `helmet` sets `default-src 'none'` for the whole API. The Swagger interface would not load with
  it.
- **Wrong comment:** `api-client.ts` says “the route checks its schema on the server”. For responses that
  is not true today.

## Decisions

### Place and form of the schemas

1. **One source:** Response schemas live in `packages/shared`, in the domain of today's file
   (`station.ts`, `world.ts`, …). Every interface becomes a schema, and the type is derived under the same
   name:

   ```ts
   export const StationSchema = z.object({ … }).meta({ id: 'Station' });
   export type Station = z.infer<typeof StationSchema>;
   ```

   The imports in frontend and API stay unchanged. `shared` already depends on Zod.

2. **Names:** `<Type>Schema` for the schema and `<Type>` for the type. For response envelopes without a
   domain type of their own, `<Route>Response` applies, for example `StationBuildingsResponse` and
   `WorldChunkResponse`.
3. **Components:** Reused schemas get `.meta({ id })`. With `jsonSchemaTransformObject` they appear in the
   spec as `components/schemas` with `$ref` instead of being written out in every route. Envelopes that
   occur only once stay inline.
4. **The two response types owned by the API move to `shared`:** `StationMiningAssignment` and
   `AdminWreck`. The service then imports the type from there.
5. **Services return the contract type:** Every service function whose result a route delivers declares the
   `shared` type as its return type. TypeScript then catches missing or wrongly typed fields at the
   typecheck and not only as a 500 at runtime.

### Content of the schemas

6. **Format on the wire, not the domain object:** Times are `z.iso.datetime()`, that is, strings. There are
   no codecs and not two types per schema. For type lie 1 this means: `toAuthenticatedUser` returns ISO
   strings, and `AuthenticatedUser` is derived from the schema. If one of the three callers in the API
   package needs `Date`, it shows up in the typecheck and is adjusted.
7. **Fields as today:** Today's form applies to every field. A field that is always there but can be empty
   is `.nullable()`. `.optional()` applies only where the key is really missing today, such as
   `OwnWorldTrip.miningStartedAt`. Nothing is restructured without need.
8. **Strict output, no passing through:** no `z.any()`, `z.unknown()`, `.passthrough()` or
   `z.looseObject()` in responses. For maps over resources and keys, `z.record(enum, …)` or
   `z.partialRecord` applies, not `z.record(z.string(), z.any())`.
9. **Unions always with a discriminator:** `VisibleWorldMovement` and every further variant use
   `z.discriminatedUnion('kind', …)`. A plain `z.union` takes the first matching branch when encoding.
   Combined with removing surplus fields, it can swallow or deliver fields of another variant. This is
   relevant to security because scanner data is involved.
10. **Field descriptions:** Today's JSDoc comments on interface fields become `.describe()`. This puts them
    into the spec, and there is no comment next to the schema any more.

### Status codes and errors

11. **One schema per status code:**
    - 200 and 201 get the response schema.
    - 202 and 204 get `z.null()` with a description. Slice 0 checks whether the library outputs this
      cleanly for empty responses. If not, the form found there applies to all.
    - `/health` gets the same schema for 200 and 503.
12. **One error format:** An `ErrorResponseSchema` in `shared` (`{ error: { code, message, details? } }`,
    `code` as an enum from `ErrorCode`) is attached to every route for `4XX` and `5XX` through a constant
    from `lib/route.ts`. The three routes with `{ message }` throw `AppError` instead. The frontend replaces
    its `errorBodySchema` with `ErrorResponseSchema`.

### Safety net and limits

13. **The schema is a second net, not a replacement.** The visibility rules stay in the services
    (`AGENTS.md`). The schema only prevents an accidentally included field from being delivered. Blurring
    such as rounded integrity or `null` outside the coverage remains service logic and keeps its tests.
14. **Make drift visible in tests:** In production, removing surplus fields is the net; in tests it would
    hide drift. `buildTestApp` therefore sets `strictSerializerCompiler`: it serializes like production and
    fails if a field was dropped. Production continues to remove the fields silently. If a service delivers
    a field that is not in the contract, the respective slice decides: include it in the schema if the
    frontend uses it, otherwise omit it in the service.
15. **Completeness check:** A test builds the app, collects all routes through `onRoute` and fails if a
    route under `/api` has no `schema.response` or `response` describes no success status. It keeps a list
    of exceptions that may only shrink. In the last route slice it is deleted.
16. **Performance:** `safeEncode` runs on every response. Critical are `/world/chunks` (large lists) and
    `/world/trips` (polled often). Measurements are taken before and after with the seed of a playtest: the
    median serialization time of 50 calls. If it costs more than 10% of the response time, the route gets a
    `known-limit:` comment and a targeted solution, such as a flatter schema for the list. It does not stay
    without a schema.

### OpenAPI

17. **Registration:** `@fastify/swagger` with `openapi: '3.1.0'`, `transform: jsonSchemaTransform` and
    `transformObject: jsonSchemaTransformObject`, registered before `autoload`. `@fastify/swagger-ui`
    delivers the spec under `/api/docs/json` and the interface under `/api/docs`.
18. **Automatic metadata** in an `onRoute` hook so that no route maintains it by hand:
    - `security: [{ bearerAuth: [] }]` if `onRequest` contains `authenticate`.
    - `tags` from the first path segment (auth, me, stations, asteroids, world, health).
    - `operationId` from method and path, for example `getStationBuildings` and `postStationAttack`. The IDs
      are stable and unique, the docs test checks that.
19. **Texts:** `summary` (one line) and `description` stand in the schema object of the route. They are taken
    from today's JSDoc comments, and the JSDoc is dropped. There is only one place.
20. **CSP:** Only the responses under `/api/docs` get a relaxed CSP (`script-src 'self'`,
    `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`), everywhere else `default-src 'none'` stays.
21. **Availability:** The docs are also reachable in production. They are meant to present the project
    and contain no secrets. Admin routes do not appear: everything under `/api/admin` is hidden
    centrally by its prefix, including schemas that only the admin panel uses.
    `/api/docs` is not affected by the rate limit exception, the rate limit is opt-in per route.

## Non-goals

- No generated API client and no codegen pipeline. The frontend keeps using `apiClient.get<T>()`, only `T`
  now reliably comes from the contract.
- No runtime check of the responses in the frontend. The server guarantees the contract.
- No versioning (`/v1`) and no comparison with older versions. There is exactly one frontend, which is
  shipped with the API.
- No checked-in `openapi.json` and no detection of breaking changes in CI. That is worthwhile only with
  external clients.
- No separate specification for the WebSocket. The messages are Zod schemas in `shared/src/realtime.ts` and
  appear in `/api/docs` as text and as the schema `RealtimeMessage`.
- No `examples` in the spec as long as nobody misses them.

## Slices

Each slice can be merged on its own. After each slice `npm run check` and the affected integration tests are
green.

### Slice 0: spike on the auth routes (done)

Implemented:

- `AuthenticatedUserSchema` and `AuthResponseSchema` in `shared/auth.ts`, plus `UserRoleSchema` and
  `UserStatusSchema`. `toAuthenticatedUser` returns ISO strings, which fixes type lie 1. The only place that
  expected `Date` was a fixture in `frontend/test/unit/auth-store.test.ts`.
- `ErrorResponseSchema` in `shared/index.ts` and `errorResponses` in `lib/route.ts`. The head of
  `lib/route.ts` contains the pattern.
- Response schemas for `GET /auth/me`, `POST /auth/login` and `POST /auth/register` (201).
- `lib/response-serializer.ts` with `strictSerializerCompiler`. `buildApp({ strictResponses })` sets it,
  `buildTestApp` switches it on.
- Tests:
  - `auth.api.test.ts`: exactly the fields of the contract, `createdAt` as an ISO string, the fields of the
    validation errors.
  - `unit/response-serializer.test.ts`: the strict check itself.

Settled:

- **202 and 204:** `z.null()` works. The route sends `reply.status(…).send(null)` because the typed provider
  requires an argument. With 204 the body stays empty, with 202 it contains `null`. The frontend treats both
  the same (decision 11 applies).
- **Strict serializer:** It needs no schema copies. It serializes like production and then compares input and
  output. Every field that the encoding dropped makes the test fail (decision 14 applies).
- **`.meta({ id })`:** The route refers to `#/components/schemas/<id>` with `$ref`, and the output schemas
  carry `additionalProperties: false`. Because input schemas are registered too, an additional `…Input`
  variant appears. Slice 1 decides whether it is a nuisance in the docs.
- **New: a `Date` in a date field of the schema is a 500.** A forgotten conversion is therefore noticed
  immediately and does not silently become the wrong type.
- **New: error responses are checked as well.** If an error response does not match, Fastify sends
  `FST_ERR_FAILED_ERROR_SERIALIZATION` (500) instead of the actual error. The first attempt with
  `details: z.json()` failed on validation errors in exactly this way, because `error.validation` carries Zod
  internals in `params`. `details` is therefore now a typed union: a list of validation errors or
  `{ reason }`. The error handler sends only `keyword`, `instancePath`, `schemaPath` and `message` of
  validation errors, `params` is dropped. This is a deliberate correction of the backend: no client read
  `params`, the frontend uses only `message`.

### Slice 1 (done): infrastructure, docs and coverage

- Install the dependencies `@fastify/swagger` and `@fastify/swagger-ui` and register them in `app.ts`.
- Set up the `onRoute` hook for security, tags and `operationId`, relax the CSP under `/api/docs`.
- Test `api-docs.api.test.ts`:
  - `/api/docs/json` is valid OpenAPI 3.1 and contains all registered paths.
  - The `operationId`s are unique.
  - Protected routes carry `security`.
  - `/api/docs` answers with HTML.
- Create the completeness test (decision 15) with the exception list of the remaining 40 routes.
- Create `contract.api.test.ts`: a seeded player with a station calls each of the 20 previously untested
  routes once over HTTP, and the test checks the success status. It contains no domain checks, those are in
  the behavior tests. From here on every schema error shows up in CI instead of in production.

Result: The test is called `test/unit/api-docs.test.ts` and builds the app without a database. The exception
list of the completeness test was empty after slice 4 and is deleted. The test also checks that every `$ref`
resolves, the docs page gets its own CSP and the API keeps `default-src 'none'`.

### Slice 2 (done): world and visibility (highest risk first)

- Schemas for `VisibleAsteroid`, `VisibleStation`, `StationVisualProfile`, `OwnWorldTrip` and `RadarContact`
  (discriminated as `VisibleWorldMovement`), also `SlotView`, `SlotMapResponse`, `Ranking`, `RankingEntry`,
  `InfluenceBreakdown`, `SectorMapResponse`, `FrontierResponse` and `WorldChunkResponse`.
- Routes: `world/chunks`, `world/trips`, `world/sectors`, `world/spawn-slots`, `world/frontier` and
  `world/ranking`.
- New cases in `scanner-visibility.behavior.test.ts` or an API test:
  - A radar contact outside the coverage delivers exactly the fields of `radar_contact` over HTTP.
  - A foreign, unscanned station delivers `integrity: null`.
- Measure the performance of `/world/chunks` and `/world/trips` (decision 16) and enter the result here.

Performance result (decision 16), measured with the serializer alone:

| Response                                                  | `JSON.stringify` | with schema |
| --------------------------------------------------------- | ---------------- | ----------- |
| `/world/chunks`, 3000 asteroids and 100 stations (608 kB) | 0.42 ms          | 0.79 ms     |
| `/world/trips`, 300 movements                             | 0.09 ms          | 0.19 ms     |

The extra 0.4 ms or so stays far below 10% of the response time. A `known-limit:` is not necessary.

### Slice 3 (done): stations

- Schemas for station, buildings with effects and construction slots, defense, spacecraft and Shipyard, build
  orders, mining assignments (`StationMiningAssignment` moves), combat report, attack forecast and world
  mission.
- Routes: all 17 under `stations/`, with 201, 202 and 204 as today.
- Existing tests: `player-economy.api.test.ts`, `queue.api.test.ts`, `combat.api.test.ts` and
  `contract.api.test.ts`.

Result: The contract test found a real deviation. `GET /stations/:id/defense` also output the internal seed
field `startingLevel` of every definition. The service now removes it. A check of all definitions from
`game-config` found no other. Spacecraft definitions carry `costs` and `requirements` on purpose, the extended
schema covers them.

### Slice 4 (done): asteroids, own player, admin, health

- Schemas for `AsteroidDetail`, `MiningPreview`, resource overview, own trips (`UserTrip`), logbook, research
  state, combat reports, world missions, admin wrecks (`AdminWreck` moves), sector unlock and health.
- Convert the three routes with `{ message }` to `AppError`; `services/mining/preview.ts` returns an
  `ErrorCode` instead of a status code for this.
- Routes: `asteroids/` (4), `me/` (10), `admin/` (2) and `health`.
- The exception list of the completeness test is then empty and is deleted.

Result: `services/mining/preview.ts` throws `AppError` (`NOT_FOUND`, `INVALID_INPUT`) and returns
`MiningPreview`. `get-asteroid` and `delete-assignment` also throw `AppError`. Health knows only `ok` and
`degraded`, the database `ok` and `error`. The route could never deliver the value `unknown`, so it is removed.
After that all 183 integration tests ran green with the strict serializer.

### Slice 5 (done): align the frontend with the backend

- Replace rebuilt types with imports from `shared`:
  - `MiningAssignment` with `StationMiningAssignment`
  - `WorldChunk` with `WorldChunkResponse`
  - `AdminWreck` with the type from `shared`
  - the inline envelopes in `station/store.ts` and `combat/DefenseTab.vue` with the `…Response` types
- `StationDetail` is composed of the contract types.
- Replace `errorBodySchema` in `api-client.ts` with `ErrorResponseSchema` and word the comment on the type
  assertion so that it is now correct.
- Every place that `npm run typecheck` then reports is a real deviation. It is fixed in the frontend, the way
  the backend delivers.
- Check in the browser: map, station panel, defense, research, logbook and admin menu load without console
  errors.

Result: vue-tsc reported no deviation after the exchange. In addition, `AssignMinersForm.vue` replaces its
rebuilt `MiningPreview` with the one from `shared`. The admin menu keeps the inline envelope
`{ wrecks: AdminWreck[] }`, which matches the route schema exactly. In the browser, map, station panel with all
tabs, research, logbook, ranking and the mining preview loaded without console errors, and all API calls
answered with 200. The admin menu could not be checked because the test account has no admin role.

### Slice 6 (done): readability of the docs

- Every route has `summary` and, where needed, `description`, taken from the JSDoc (decision 19).
- Every field with a non-obvious meaning has `.describe()` (decision 10). At least: `scanned`, `integrity`,
  `remainingFraction`, `signature`, `velocityX/Y` and `groupSize`.
- The spec has been clicked through once in the Swagger interface: every group opens, `$ref`s resolve, and
  “Authorize” works with a token.
- Short section in `README.md` with the link to `/api/docs` and the two sentences on the contract principle.
- `npm run verify` passes.

Result: All 43 routes have `summary`, most also `description`. The JSDoc comments of the routes are removed, and
`api-docs.test.ts` checks that no route stays without `summary`. `.describe()` is added for `groupSize` and the
own `integrity`. The Swagger interface shows all groups, the union of `/world/trips` with both variants and 52
components. The “Authorize” dialog opens with `bearerAuth`. A call with a token was not played through there, the
integration tests cover the token transport. `npm run verify` passes: 178 API unit, 19 frontend unit and 183
integration tests as well as the playtest E2E. A frontend fixture without `code` in the error response came to
light in the process. It is aligned with the contract.

## Risks

- **500 instead of drift:** A response that does not match the schema is a server error from now on. This is
  caught by the typecheck of the service return types (decision 5), the strict test serializer (decision 14) and
  the HTTP call of every route (slice 1).
- **Fields disappear silently in production:** If a schema lacks a field, production removes it without an
  error. The strict test serializer makes this visible in CI. If it is dropped after slice 0, only the rule
  remains to derive every schema from the existing interface and not from memory.
- **Performance** with large lists, see decision 16.
- **Bundle size:** The frontend imports the types with `import type`, which costs nothing. Only runtime imports
  such as `ErrorResponseSchema` count, and Zod is already included in the frontend.
- **Build process:** `shared` is built before API and frontend (`build:packages`). New Zod exports do not change
  that.
