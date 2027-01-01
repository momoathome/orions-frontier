# Frontend

Vue 3 without Pinia: stores are module-wide `reactive()` objects (`useXStore()`). `main.ts`,
`App.vue` and `router/` start the app; below them are `features/` (domain units) and `shared/` (the
base). `npm run check:boundaries` (dependency-cruiser, `.dependency-cruiser.frontend.cjs`) checks the
rules here.

## Rules

- A folder in `features/` is one domain unit, named like the API module. From outside, import it only
  through its `index.ts`, which exports exactly what other features, the router or the app need.
  Inside the feature import directly, never through its own `index.ts`.
- No cycles, not even through `index.ts` or type-only imports. Dependencies point downwards as in the
  API: `research` does not know `station`, `station` reads research modifiers from `research`. If a
  lower unit needs data from above, it comes in as a prop (for example stations for
  `ResearchDetail`).
- `shared/` imports no feature and not the app.
- A store belongs to the feature whose data it holds.

## Features

| Folder          | Content                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------- |
| `legal`         | Legal notice, privacy policy and the links to them                                                 |
| `auth`          | Account, session, pages for login, registration and password, account settings                     |
| `site`          | Public pages in English and German: home, guide, ships, game data, comparison                      |
| `research`      | Research state, modifiers, research tree, requirement chips                                        |
| `logbook`       | Logbook, unread entries                                                                            |
| `notifications` | Notifications outside the tab: subscribing, sounds, settings; they are displayed by `public/sw.js` |
| `achievements`  | Overview, badges and the unlock effect                                                             |
| `messages`      | Private messages, message button, blocking                                                         |
| `ranking`       | Ranking                                                                                            |
| `station`       | Station list and details, buildings, build slots and queue, build rules, founding                  |
| `fleet`         | Spacecraft, shipyard                                                                               |
| `mining`        | Asteroid panel, assigning and recalling miners, logistics                                          |
| `combat`        | Combat reports, attack target, station defense                                                     |
| `missions`      | Frontier: expeditions, colonies, salvaging debris fields                                           |
| `transport`     | Transports between your own stations: once or as a route                                           |
| `onboarding`    | Beginner missions: briefing card, claiming, chapter overview                                       |
| `feedback`      | Window for a message to the operator, opened from the HUD and while founding a station             |
| `overview`      | Situation overview across all features: trips, warnings, running work, HUD, station panel          |
| `map`           | Map page (`MapView`) and Pixi renderer (`world/`); puts all features together                      |
| `admin`         | Admin panel: overview, players, balancing, world and bots, feedback, as a chunk of its own         |

`overview` holds the sync of the game screen: `start()` loads stations, trips, combats, logbook and
ranking, and reloads after ticks, completions and reconnects. `station` itself only listens to events
that concern a station.

## Public pages

`shared/lib/site-pages.ts` lists the pages for search engines with title, description and date. The
build writes them through `prerender.ts` as finished HTML to `dist`, plus `sitemap.xml` and an empty
shell with `noindex` for all other routes except those of the admin panel; Caddy answers addresses without a file with 404. The markup
must come out the same on the server and in the browser (no `window` in setup), and the CSP forbids
`style` attributes in it. Add new pages only for a topic of their own, not for search terms.

`shared/lib/visits.ts` counts the page a visit starts on, if it is one of these or the registration:
`main.ts` calls it once per page load, and it sends nothing while a login is stored. It uses no
cookie, storage or token. A new public page needs its key in `visitPages` of `packages/shared`.

## Admin panel

Everything below `/admin` exists only for the role `admin`: the router shows everybody else the
normal not-found page at the same address, without loading the chunk, and nothing outside the panel
links to it. The build writes no file for these routes, so Caddy answers with the 404 page, which
starts the app for an admin too. A new area needs an entry in `features/admin/areas.ts` and a route
among the children of `/admin`.

## Shared

- `shared/api/`: HTTP and WebSocket client.
- `shared/lib/`: formatting, debounce, resource names and colors, `live` (clock and connection status).
- `shared/ui/`: building blocks without domain knowledge (`UiModal`, `PanelShell`, `CostList`,
  `QueueDock`, …).

## New code

If it belongs to a feature, it goes there; if another feature needs it, add it to that feature's
`index.ts`. Only what knows no feature belongs in `shared/`. For a new feature: create a folder with
an `index.ts` and add it to this table.
