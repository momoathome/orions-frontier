# Implementation plan: ship cards in the Fleet tab

Status: steps 1 and 2 are built (2026-12-30), step 3 is open. Backlog item 20 in the [design compass](./design-compass.md#backlog).

## Goal

Build a ship without scrolling. The request comes from a player: the stats card pushes the build form out of sight.

Today the tab stacks three things: the list of all ships, the card of the selected ship and the build form. The list grows with
every unlocked ship, so the more a player owns, the further away the build button gets. One ship is always selected, so the
card can never be closed.

## Solution

The list becomes a list of cards that open in place. A click on the Mole turns its row into the Mole card, with everything
about the Mole inside: building, numbers and stats. The separate card and form below the list go.

```
Closed                                 Mole open
┌────────────────────────────────┐     ┌────────────────────────────────┐
│ ▌[img] Mole            ×22   ⌄ │     │ ▓▓▓▓▓▓▓▓▓ flat picture ▓▓▓▓▓▓▓ │
│ ▌      Miner        5 idle     │     │ Mole  Miner        ×22       ⌃ │
├────────────────────────────────┤     │                  5 idle        │
│ ▌[img] Collector        ×0   ⌄ │     │ [−] [ 1 ] [+] [Max] [ Build 1 ]│
├────────────────────────────────┤     │ Carbon 80  Titanium 60 …   57s │
│ ▌[img] Merlin           ×1   ⌄ │     │ Crew 2       Crew slots 63 / 95│
└────────────────────────────────┘     │ ────────────────────────────── │
                                       │ 17 busy · 2 crew each          │
                                       │ Attack 3 ▓░░    Defense 3 ▓▓░  │
                                       │ Speed 80 ▓▓░    Cargo 100 ▓▓░  │
                                       │ Mining 600 ▓▓▓                 │
                                       ├────────────────────────────────┤
                                       │ ▌[img] Collector        ×0   ⌄ │
                                       └────────────────────────────────┘
```

## Decisions

| Question                       | Decision                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| How many cards are open?       | At most one. Opening another closes the first, so the list stays short.                                         |
| What is open at the start?     | Nothing: the whole fleet at a glance. With only one ship in the fleet its card is open.                         |
| How does a card close?         | A second click on its head.                                                                                     |
| What comes first in the card?  | Building. The stats follow below, because they are read once and building happens all the time.                 |
| How large is the picture?      | A strip of 144 px instead of about 186 px; 96 px on low screens. Planned were 112 px.                           |
| Do the stats get a toggle too? | No. With building on top they are no longer in the way, and a second level to open would only add a click.      |
| What happens to the filter?    | It stays. A card the filter hides is closed.                                                                    |
| What about the amount?         | It starts at 1 for every card. Today the amount typed for one ship stays in the field when another is selected. |
| Locked ships the player owns   | As today: the card shows what unlocks them instead of the form.                                                 |
| Is the open card remembered?   | No. Changing the tab or the station closes it.                                                                  |

Two things go because they repeat what is already visible: the line "Production slots" (the "In production" area below shows the
slots) and the colored glow behind the list (the picture and the color of the role are on the card).

## Technology

Only the frontend changes, all of it in `apps/frontend/src/features/fleet`. API, database and game rules stay as they are.

- **`ShipCard.vue` (new):** one ship, closed or open. It takes the row, the picture, the numbers and the stats from
  `FleetTab.vue`. The head is a real button inside the heading, with `aria-expanded` and `aria-controls`, so it works with the
  keyboard and screen readers.
- **`FleetTab.vue`:** keeps the filter, the highest value per stat and the key of the open ship (`openKey`, `null` when all are
  closed). The fallback to the first ship goes.
- **`BuildForm.vue`:** loses its own frame and heading, because it now stands inside the card. It exists only while the card is
  open, so the reset on a ship change and the prop `productionSlots` go. Costs, limits and the request stay unchanged.
- **Motion:** opening and closing run at the same time (`--ui-fold`, 280 ms): the head grows, the large picture comes in, the
  small one makes room, the content follows and the stat bars fill. A quick second click turns the movement around. With reduced
  motion it only fades.
- **Scroll position:** when a card above closes, everything below moves up. While the cards move, the list scrolls along: the head
  that was clicked stays where it is as far as the length of the list allows and gives way only as far as its card needs room. A
  card taller than the list ends with its top in sight. Not `scrollIntoView`: it could scroll the map as well.
- **Refreshes:** the station store replaces the fleet data regularly. The open card and a typed amount must survive that, so
  the cards are keyed by the ship, as the rows are today.

## Steps

1. **Cards that open in place:** `ShipCard.vue`, the smaller `BuildForm.vue` and the new `FleetTab.vue`, with motion and
   scroll position.
2. **Test:** `fleet.e2e.ts`: the only ship of a new pilot stands open; with two ships all start closed, opening one closes the
   other, the build button is in sight, and an order appears under "In production".
3. **Link from research (small, can follow later):** "Build at Shipyard" opens the Fleet tab with the card of that ship open. The
   links to buildings (`focusBuilding` in the station store) work the same way but are not merged yet, so this waits for them.

## Done when

- At 1440 × 900 the build button of every ship is in sight after one click, without scrolling by hand. At 1366 × 650 the same
  holds for the amount, the button and the costs.
- This is checked in the browser as the tester with few and with all ships, with the first and the last card, by mouse and by
  keyboard.
- `npm run check` and the new end-to-end test pass.

## Not part of this

- The cards of the Buildings and Defense tabs.
- Building several types of ship in one order.
- Phones: together with item 14 of the design compass.
