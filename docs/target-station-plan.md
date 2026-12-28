# Implementation plan: diplomacy in the panel of foreign stations

Status: implemented. Way of working, test commands and commit rules as in the
[sector plan](./sector-expansion-plan.md#way-of-working-red--green--refactor).

## Goal

A click on a foreign station first shows **who it belongs to and what you can do with them**. The
attack is one action among several and opens a modal in which you choose ships and warp.

## Starting point

- `TargetStationPanel.vue` shows coordinates, distance, integrity and right away the attack form with
  forecast, warp and start button, the same for bots and players. For alliance members it becomes the
  support form.
- You cannot see the owner: `VisibleStation` has `ownerId`, `ownerType` and `allianceTag` but no name.
- Warp is already built in (`WarpOption`, appears only with Warp Drive).
- All alliance actions exist as routes: invitation (`POST /alliances/:id/invitations` with the player
  name), application (`POST /alliances/:id/applications`), diplomacy (`POST /alliances/:id/relations`).
  This plan brings them into the panel and changes no game rule.

## Target picture

```text
┌ Target station: Quarry-97 ────────────── ✕ ┐
│ [ABC] Commander Nova · Player · At war     │  owner
│ Coordinates   Distance   Integrity         │
│ Last report: Station defense 72, …         │
│                                            │
│ DIPLOMACY                                  │
│ [ Invite to alliance ]                     │  only matching actions
│                                            │
│ [ Attack ]  (or Send support)              │  footer, opens the modal
└────────────────────────────────────────────┘
```

Attack modal: ship selection, chance of winning and expected loot, flight time and warp, start button.

### Which action when

| Owner of the station                             | Diplomacy                                        | Main action  |
| ------------------------------------------------ | ------------------------------------------------ | ------------ |
| Bot                                              | none (bots are in no alliance)                   | Attack       |
| Player without an alliance, I am founder/officer | Invite to alliance, or "Invited"                 | Attack       |
| Player without an alliance, otherwise            | none                                             | Attack       |
| Player in another alliance, I have none          | Apply to [TAG], or "Applied"                     | Attack       |
| Player in another alliance, founder/officer      | Pact, NAP or War; otherwise the current relation | Attack       |
| Player in another alliance, I am only a member   | only the current relation                        | Attack       |
| Member of my alliance                            | none                                             | Send support |

Rights come from `canAllianceAction` (`manage_requests`, `diplomacy`); the server checks them itself as
before. Without an action and a relation the section is left out. Pact and NAP still allow an attack
([alliance plan](./alliance-plan.md), question 8); the attack modal points this out in one line.

## Slice 1: attack in a modal

1. `LaunchFleetModal.vue` in `features/combat/`: ship selection, forecast, warp, sending and the error
   message move over unchanged from `TargetStationPanel.vue`. `allied` switches between attack and
   support as today. The frame is `UiModal`, as with `AssignMinersForm`.
2. `TargetStationPanel.vue` keeps the header, the values and the last report. The footer has one
   button: **Attack** (red) or **Send support**. Without a selected station of your own or without
   warships that are ready it is disabled and states the reason (UI rule R4).
3. The modal closes after the start and reports `launched` as before. The panel then says "Attack
   launched." On an error it stays open with the selection.
4. The panel gets a slot `diplomacy` for slice 2.

Check: frontend E2E, one test: click a foreign station, no input field in the panel, Attack opens the
modal, the attack starts, the modal closes. Warp is visible in it only with Warp Drive.

## Slice 2: show the owner

1. `VisibleStationSchema` gets `ownerName`. `listStationsInChunks` already reads `users`; only the
   column `username` is added, no new join. No migration.
2. The name is not new information: `/world/ranking` already publishes the name, tag and position of
   every station today. Add a line to `docs/scanner-visibility.md` ("name, owner, position …").
3. Panel header: `[TAG] Name`, "Player" or "Bot".

Check: `scanner-visibility.behavior.test.ts`, `ownerName` is set inside and outside the coverage,
integrity stays `null` outside.

## Slice 3: diplomacy actions

1. `StationDiplomacy.vue` in `features/alliance/`, exported through `index.ts`. `combat` must not
   import `alliance` because `alliance` already imports `combat` (a cycle, which `npm run check`
   forbids). `MapView` therefore puts the component into the slot from slice 1.
2. Which action applies is decided by a pure function `stationDiplomacy(...)` following the table
   above. It only needs store data: `mine` (alliance, role, open requests), `relations` and the
   station.
3. Inviting uses `ownerName`, open invitations come from `mine.requests`. Applying and diplomacy need
   the alliance id for the tag: from `store.list`, after `refreshList()`. No new route.
4. War is active at once and can only be ended after 48 hours, so it asks for confirmation. Pact and
   NAP are only proposed.
5. Results and errors appear next to the button, for example "Invited, open for 7 days".

Check: Vitest for `stationDiplomacy` with every row of the table. The existing integration tests cover
the rights of the routes.

## Completion

`npm run check` and its test for every slice. No new game mechanic is created, so `npm run verify` is
not needed.

## Not in this plan

- **Writing a message:** comes with the private messages ([backlog](./design-compass.md#backlog) item 5) as another line in the diplomacy section. No disabled button until then.
- Player profile, blocking, address book (backlog items 5 and 6).
- Showing the target's attack protection in advance: `VisibleStation` does not contain it, and the
  server rejects at the start as before.
- Diplomacy with bots.

## Decisions

1. **War right in the panel:** yes, with confirmation.
2. **Pact and NAP do not block attacks**, as in the alliance plan. The attack modal points this out.
