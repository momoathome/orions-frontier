<img src="docs/orions_frontier.png" alt="Orion's Frontier" width="400">

# Orion's Frontier

[![CI](https://github.com/momoathome/orions-frontier/actions/workflows/ci.yml/badge.svg)](https://github.com/momoathome/orions-frontier/actions/workflows/ci.yml)

**My personal space game project**

For many years I wanted to create a browser game of my own, inspired by the great classics but with
my own vision. After countless attempts and discarded versions it became a persistent idle browser
game: one shared, living galaxy full of space stations, ships and finite asteroids.

At its center lies the Orion Belt. You make the economic and strategic decisions and the game
carries them out, even while you are offline. Players and bots open up asteroids, send miners on
visible round trips, found more stations and fight for their place in the heart of Orion. All of
them follow the same persistent rules for travel, costs and time.

---

## Features

- **Live map:** A persistent world of sectors, rendered with Pixi. Miners, fleets and missions show
  up as round trips on the map and update live over WebSocket. Unknown space lies under fog; stars,
  wrecks and superstructures such as the Ancient Gate shape the sectors.
- **Mining:** Finite asteroids with Carbon, Titanium and Hydrogenium. Kyber and Astatine lie in rare
  fields where four sectors meet; only the Titan can mine massive asteroids. Several players can
  drain the same asteroid, and a resource search finds matching asteroids in scanner range.
- **Space stations:** Upgrade buildings, storage and build slots. Storage capacity decides how long
  you can stay offline without losing income.
- **Real build queues:** Ships, defense and research run in queues, can be cancelled and complete
  exactly once, also after a restart.
- **Research:** Account-wide technologies in four lanes and five tiers. They improve mining,
  storage, propulsion, scanners, construction and combat, unlock ships and defenses, and open new
  options such as the Warp Drive, which halves flight times for Hydrogenium.
- **Exploration and colonization:** Scanners limit what you see. Voyager drones explore unknown
  sectors, Settlers carry a cargo of your choice to a free station slot and become the new station
  there. Research allows up to ten colonies.
- **Transports:** Freighters move resources from one of your stations to another, once or on fixed
  routes. Whatever does not fit into the target's storage flies back.
- **PvP and destruction:** Attack stations, break their defense and wear down their integrity with
  bombers until the station is destroyed. Research strengthens both siege and defense. New players
  are protected for 24 hours.
- **Salvage:** Battles leave debris asteroids behind, and wrecks drift in most sectors. Salvagers
  work them the same way miners work asteroids.
- **Alliances:** Up to 20 members with ranks, a shared situation overview, a board and an alliance
  ranking. Allies protect each other with stationed fleets, share their scanner radar through
  research, and make alliance pacts, non-aggression pacts or declare war.
- **Bots:** Economic and warlike bots with their own profiles play by the same rules as players.
- **Influence and ranking:** What you build determines your Influence and your rank in the universe,
  for players and alliances alike.
- **Logbook:** Records mining, build orders, research, combat, alliance events and more.

## Roadmap

- [ ] **Balancing:** Tune research costs, colonization, bot goals and attack behavior against the
      playtest baseline.
- [ ] **Radar:** Stealth and a radar log.

## Tech stack

- **Frontend:** Vue 3, Vue Router, Pixi.js, Tailwind CSS, Vite
- **Backend:** Node.js, Fastify, WebSocket (`ws`), Zod
- **Database:** PostgreSQL with Drizzle ORM
- **Language and tooling:** TypeScript, npm workspaces, ESLint, Prettier, dependency-cruiser,
  Node test runner
- **Infrastructure:** Docker Compose

## Architecture

The API is a modular monolith. The domain logic lives in service folders under
`apps/api/src/services`, which build on each other in fixed layers:

```text
auth, research, map, logbook, fleet, notifications, achievements
  → alliance, messages, absence → station → missions → world, mining, combat, ranking, onboarding
  → transport, account → bot → simulation
```

A folder imports only folders of lower layers, and only through their `index.ts`; `lib` is the base
and knows no services. dependency-cruiser enforces these rules on every `npm run check`, and in the
frontend it does the same for the boundaries between the feature folders under
`apps/frontend/src/features`. Details: [services/README.md](apps/api/src/services/README.md).

### Invariants

- PostgreSQL is the single source of truth; state transitions are atomic, also under concurrency.
- Timed work survives restarts and completes at most once.
- Bots use the same services, costs, ownership and visibility rules as players.
- Private and scanner-limited data is filtered by the server, never by the client.
- World generation and rule calculations are deterministic.

### API contract

Every route describes its answer with a Zod schema from `packages/shared`. The server encodes every
answer with it, and the frontend uses the types derived from it instead of its own copies. The same
schemas produce the OpenAPI specification at `/api/docs` (JSON: `/api/docs/json`).

### Security

Signing in uses a JWT in `localStorage` that is valid for seven days. This is a deliberate choice:
the API reads role and account status from the database on every request, so the token alone grants
no rights the account no longer has. The frontend renders no `v-html`, and a strict Content Security
Policy (sent as a header by Caddy in the frontend, see `deploy/Caddyfile`, and `default-src 'none'`
in the API) limits the damage of an XSS hole.

API tokens for tools only read, and only on routes that run `authenticateRead`. The database keeps
their hash, and like sessions they end with a new password or the account.

## Getting started

You need Docker with Docker Compose.

### Step 1: Clone the repository

```bash
git clone https://github.com/momoathome/orions-frontier.git
cd orions-frontier
```

### Step 2: Create the environment file

```bash
cp .env.example .env
```

### Step 3: Start

```bash
docker compose up --build
```

With npm installed, `npm run dev` does the same.

The first start builds dependencies, packages and containers. The API runs pending database
migrations on its own.

- Frontend: <http://localhost:5173>
- API: <http://localhost:3000/api>
- Health check: <http://localhost:3000/api/health>
- API docs: <http://localhost:3000/api/docs>
- WebSocket: `ws://localhost:3000`

To stop:

```bash
docker compose down
```

For a full local reset:

```bash
docker compose down -v
```

## Workspace

```text
apps/
  api/           Fastify API, simulation and PostgreSQL access
  frontend/      Vue frontend and Pixi world
packages/
  game-config/   Current game definitions and balancing values
  shared/        Shared domain and transport types
```

The root `package.json` is the only entry point for installation and cross-workspace commands.
Internal packages are linked through npm workspaces.

## Local tooling

You need Node.js 24.11 or newer and npm 10 or newer.

```bash
npm install
npm run check
npm run build
npm run test:unit
npm run test:integration
```

Common commands:

```bash
npm run typecheck
npm run lint
npm run format
npm run db:migrate
npm run world:report
```

The API runs migrations automatically on start. `npm run db:migrate` is only needed to repeat them
by hand and loads the local `.env` file for that. `npm run world:report` generates the configured
starting world purely in memory and prints the number of asteroids and the amount of resources per
sector.

Migrations live under `apps/api/src/lib/db/migrations`, starting with `0000_initial.sql`; the API
applies missing ones on start.

`npm run test:unit` checks the pure game logic without external infrastructure. The tests live under
`apps/api/test/unit`. `npm run test:integration` starts its own throwaway PostgreSQL instance
(`compose.test.yaml`, the dev world stays untouched). The tests under `apps/api/test/integration`
cover, among other things, API routes, concurrent spending and mining, complete mining round trips,
bots, exploration, colonization, combat, salvage, research, alliances and WebSocket authentication.
`npm run verify` runs the static checks, an audit of the runtime dependencies (`npm run audit`), the
build, both test groups and the playtest E2E (`npm run test:playtest-e2e`) together.

Single workspaces can be addressed directly:

```bash
npm run dev --workspace @orions-frontier/frontend
npm run dev --workspace @orions-frontier/api
```

The API then needs the values from `.env` and a running PostgreSQL, so Docker Compose is the
intended entry point for normal development. WebSocket and simulation run inside the API process;
work that is due is caught up from PostgreSQL.

## Test strategy

- **Unit (API):** pure game logic without infrastructure, `apps/api/test/unit`, Node test runner.
- **Integration (API):** against a real, throwaway PostgreSQL instance; checks routes, concurrency,
  ownership, visibility and time-based completion.
- **Playtest:** accelerated simulation of whole worlds with bots; stops when an invariant is
  violated (see below).
- **Unit (frontend):** Vitest for stores and helpers, `apps/frontend/test/unit`.
- **E2E (frontend):** Playwright smoke test through registration, founding a station and the map.
  It needs the running dev stack (`npm run dev`) and creates test accounts there:

  ```bash
  npm run test:e2e
  ```

GitHub Actions runs checks, audit, unit tests, build and the integration tests on every push and
pull request.

## AI-assisted development

Most of this project is built with AI agents (Claude Code, Codex). To keep that sustainable, the
guard rails are checked by machines instead of only being written down:

- [AGENTS.md](AGENTS.md) records the product goal, invariants and working rules for agents.
- A pre-commit hook runs `npm run check`: type check, strict ESLint (among other things no `as`
  casts and no module mocks), module boundaries and Prettier.
- `npm run verify` is the gate for new or changed mechanics: all checks, both test groups and the
  playtest E2E.
- Limits we accept on purpose are marked with a `known-limit:` comment right in the code.

## Accelerated playtest

The playtest runs without an HTTP server and without waiting in real time, against its own
disposable PostgreSQL instance. It accepts neither the development nor the normal test database.

```bash
npm run playtest -- \
  --seed local-trial \
  --duration-hours 24 \
  --step-seconds 60 \
  --join-interval-minutes 15 \
  --population-limit 12 \
  --snapshot-interval-minutes 15
```

Without flags the same values apply, apart from the seed, and the virtual start is
`2030-01-01T00:00:00.000Z`. `--config <file.json>` loads a configuration; single CLI flags override
the file. Profile weights can be set with `--profile-technocrat 4`, for example, and the matching
flags for `industrialist`, `pioneer` and `warlord`.

The versioned JSON report is written to `artifacts/playtests/` by default. Hard invariant violations
end the run with an error status and produce a valid partial report. Softlock and balance findings
are only warnings: they appear in the report with evidence but do not change the exit code in
version 1.

Quick technical check:

```bash
npm run test:playtest-e2e
```

Reproducible presets live under `configs/playtest/`. The technical development baseline covers three
fresh worlds and runs 72 virtual hours for each, so that it also measures colonization and attacks
after the 24-hour protection:

```bash
npm run playtest:baseline
```

The seeds run side by side. To judge a change, run the baseline before and after it with a label,
which names the folder below `artifacts/playtests/`, and compare the reports:

```bash
npm run playtest:baseline -- --label before
npm run playtest:baseline -- --label after
node scripts/compare-playtests.mjs before=a.json,b.json,c.json after=d.json,e.json,f.json
```

### Time-lapse to watch

```bash
npm run time-lapse
```

Starts a separate, disposable world next to the dev stack, with game time running 60 times faster:
72 game hours take 72 minutes. The map is at `http://localhost:5174/map` (`ADMIN_EMAIL` /
`ADMIN_PASSWORD` from `.env`; without a `.env`, as in a fresh worktree, `tester@dev.test` /
`dev-tester-password`). Bots play through the same services, one of 12 synthetic players
joins every 6 game hours, and the world grows by new sectors. The dev user is protected from attacks
for one year of game time as long as they do not attack anyone. `Ctrl+C` deletes the world;
`TIME_LAPSE_SCALE=120 npm run time-lapse` changes the speed.

## Development principle

We do not extend the technical head start we have with more of the classic browser game catalogs. New
work strengthens the player-driven idle core: finite asteroids, visible mining round trips,
understandable performance numbers and deliberate investment decisions.

Direction, decisions and target numbers are in the [design compass](docs/design-compass.md), open work is
on the project board linked there. The contracts of the individual systems:

- [Mining loop](docs/mining-loop.md)
- [Station capacities](docs/station-capacities.md)
- [World generation](docs/world-generation.md)
- [Scanner and visibility](docs/scanner-visibility.md)
- [Bot system](docs/bot-system.md)
- [Research](docs/research.md)
- [Sectors, expeditions and colonies](docs/sector-expansion.md)
- [Bombers and destruction](docs/station-destruction.md)

Implementation plans (`docs/*-plan.md`) carry their state in the status line and describe the moment
they were implemented. What applies today is in the contracts above and in the code.

## Wikis, tools and API

The game runs at <https://orionsfrontier.com>. Fan content is welcome:

- **Game data:** Values, costs, requirements and formulas are at
  [orionsfrontier.com/data](https://orionsfrontier.com/data) and
  [/ships](https://orionsfrontier.com/ships), straight from `packages/game-config`. The same data as
  JSON is at [/api/game-data](https://orionsfrontier.com/api/game-data), without a login and for web
  pages on any domain. You may use it in wikis, guides and calculators, along with the game's
  artwork.
- **API:** Your own tools may use the API with the player's account. For that, players create an API
  token under Settings › Account. It only reads, never messages or the email address, is valid for a
  year and can be revoked at any time, so no tool needs the password. The
  [API docs](https://orionsfrontier.com/api/docs) describe routes, units, error codes and live
  events.
- **Limits:** non-commercial, not presented as official, within the request limits (120 per minute
  and account with API tokens), no automated playing; password and token stay on the player's
  device.

The API has no versions yet and can change. The rules are in section 2a of the license
([English translation](LICENSE.en)); the German [LICENSE](LICENSE) is binding.

## License

Copyright © 2024–2026 Maurice Knoll. All rights reserved.

Orion's Frontier is a personal passion project and **not open-source software**. You may view the
source code, the artwork and all other content and run them locally for private learning;
[wikis and tools](#wikis-tools-and-api) may do more. Publishing, redistributing, running your own
servers, re-releasing, commercial use and training AI models are expressly prohibited without prior
written consent. The full text in [LICENSE](LICENSE) (German) is binding;
[LICENSE.en](LICENSE.en) is a translation.

## Feedback

Feedback is welcome through [GitHub Issues](https://github.com/momoathome/orions-frontier/issues).

**Have fun exploring the universe!**

- [@momoathome](https://github.com/momoathome) - Maurice
