# Services

The game rules of the API as a modular monolith. Routes, `src/index.ts`, `src/seed.ts` and
`src/tools/` call the modules; below them there is only `lib/` (the base). Every module owns its
tables and queries them in `<module>/repositories/`. `npm run check:boundaries` (dependency-cruiser,
`.dependency-cruiser.cjs`) checks all the rules here.

## Rules

- A folder is one domain unit. From outside, import it only through its `index.ts`, which exports
  exactly what other folders, routes or tools need. Inside the folder import directly, never through
  its own `index.ts`.
- A folder imports only folders of **lower** layers, never of its own or a higher one. If a lower
  layer needs something from above, it comes in as a parameter or return value.
- No cycles, not even through type-only imports.
- `lib/` imports no services. Routes do not query the database themselves (except `/health`), and
  services know neither routes nor `tools/`.
- Services query the database only through their **own** repositories. They import `drizzle-orm` and
  `lib/db/schema` at most as types (`import type`); `getDb()`, `Tx` and `QueryDb` from `lib/db` stay
  allowed for transactions.
- Tests may import internals directly.

## Data ownership

Every table belongs to exactly one module. Only that module's repositories read and write it; other
modules, routes and `tools/` get the data through the owner's `index.ts`. There the owner exports the
functions others need, with a domain name (`payStationCosts`, `reserveSpacecraft`,
`listUserResearch`, …), never the repository itself. This way bots read the same data as players.

| Module          | Tables                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------- |
| `auth`          | `users`, `api_tokens`, `player_activity`, `activity_totals`, `admin_actions`, `player_notes`                          |
| `research`      | `user_research`                                                                                                       |
| `map`           | `sectors`, `asteroids`, `asteroid_veins`, `asteroid_assignments`, `spawn_slots`, `mined_out_asteroids`                |
| `logbook`       | `logbook_entries`                                                                                                     |
| `fleet`         | `spacecraft_trips`, `transport_routes`                                                                                |
| `station`       | `stations`, `station_resources`, `station_buildings`, `station_spacecrafts`, `spacecraft_build_orders`, `queued_jobs` |
| `missions`      | `world_missions`                                                                                                      |
| `combat`        | `combat_missions`, `station_garrisons`                                                                                |
| `alliance`      | `alliances`, `alliance_members`, `alliance_requests`, `alliance_posts`                                                |
| `bot`           | `bot_controllers`                                                                                                     |
| `onboarding`    | `user_onboarding`                                                                                                     |
| `notifications` | `push_subscriptions`                                                                                                  |
| `achievements`  | `user_counters`, `user_achievements`                                                                                  |
| `messages`      | `direct_messages`, `user_blocks`                                                                                      |
| `feedback`      | `feedback`                                                                                                            |
| `announcements` | `announcements`                                                                                                       |
| `admin`         | `daily_stats`, `page_visits`, `error_counts`, `backups` (written by `deploy/backup.sh`)                               |

The owner is the lowest module that needs the table, so that all others can reach it through the
layers. That is why trips live in `fleet` (layer 1) and not in `transport`: mining, combat, station
and the world view read or write them. `queued_jobs` belongs to `station` because buildings, defense
and research are paid from a station and started in one queue; the research queue
(`station/research-queue.ts`) therefore lives there, while `research` keeps levels and effects.

Transactions may cross module boundaries: a module opens `tx` and passes it to the functions of other
modules, so that one move in the game stays atomic. Whoever opens `tx` decides the lock order.

The schema in `lib/db/schema` stays central; it is the contract for migrations and `drizzle-kit`.

## Repositories

They live in `<module>/repositories/`, one file per schema file in `lib/db/schema` (`stations.ts`,
`asteroids.ts`, …); child tables such as `asteroidVeins` belong in the file of their parent table. A
query with a join lives in the repository of the table whose rows it returns; it may read foreign
tables but write only its own.

- Plain functions, first parameter `db: QueryDb` (reading, inside or outside a transaction) or
  `tx: Tx` (writing, locking). The service opens the transaction.
- Names say what happens: `find…`, `list…`, `insert…`, `update…`, `delete…`; `…ForUpdate` locks the
  row. Atomic conditions carry a domain name and report whether they applied, for example
  `reserveSpacecraft(tx, id, amount): Promise<boolean>`.
- No game rules: no `AppError` messages, no values from `game-config`. Checking and reporting stays
  in the service.
- Repositories import only `lib/db`, `@orions-frontier/shared` and repositories of their own module,
  no services.
- Value constants from the schema that services need (for example `goalTypes`) are passed on by the
  matching repository; services import the schema only as a type.

## Layers

| Layer | Folders                                                                                                     | Content                                                                                                                                                                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | `lib/`                                                                                                      | Database and schema, execution context, realtime, travel, world configuration and generation, completion events                                                                                                                  |
| 1     | `auth`, `research`, `map`, `logbook`, `fleet`, `notifications`, `achievements`, `feedback`, `announcements` | Accounts; research levels and effects; sectors, asteroids, visibility geometry; logbook; trips; notifications outside the tab; counters and achievements; messages of players to the operator and of the operator to all players |
| 2     | `alliance`, `messages`, `absence`                                                                           | Alliances, ranks, requests, diplomacy, version of the shared scanner coverage; private messages and blocking; report of what happened during an absence                                                                          |
| 3     | `station`                                                                                                   | Station, resources, buildings, defense, spacecraft, queues including research, scanner coverage (with alliance radar)                                                                                                            |
| 4     | `missions`                                                                                                  | World missions (expedition, colony)                                                                                                                                                                                              |
| 5     | `world`, `mining`, `combat`, `ranking`, `onboarding`                                                        | Map and asteroid view; mining assignments, cargo, preview; combat, salvage, destruction; ranking; beginner missions                                                                                                              |
| 6     | `transport`, `account`                                                                                      | Player trips, settling arrivals and passing them on to mining or combat; deleting an account                                                                                                                                     |
| 7     | `bot`                                                                                                       | Bot decisions; they use the same services as players                                                                                                                                                                             |
| 8     | `simulation`, `admin`                                                                                       | The tick: works through everything that is due in a fixed order; figures and player pages of the admin panel, daily sums                                                                                                         |

For a new folder: add it to `LAYERS` in `.dependency-cruiser.cjs` and to this table.
