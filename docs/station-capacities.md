# Station capacities

## Storage

The Warehouse's `storage_capacity` applies separately to each resource of a station. Returns from
mining, salvage and raids store at most the space that is still free. Excess cargo is lost and does
not count towards the displayed delivery rate.

A running Warehouse upgrade raises the capacity only when it completes. Existing stock above the limit
is kept but receives nothing more until spending makes room again. The exception are bombers: when they
lower the Warehouse, the excess falls into the debris field of the battle.

The capacity grows exponentially like the upgrade costs: `5000 × 1.45^(level − 1)`, rounded to 100
(level 1: 5,000, level 5: 22,100, level 10: 141,700, level 20: 5,820,500). Two rules follow from this:

- The next upgrade of every building at the same level always fits into storage. Core level 20 needs
  1,680,550 Carbon, the Warehouse at level 19 holds 4,014,200. A unit test guards this.
- A station whose Warehouse keeps up with Core and Dock can be left alone overnight. With three
  Moles (the state after mission 4) on two resources (about 570/h each), level 1 lasts just under 9
  hours. Players who let the Warehouse fall behind the fleet have to look in more often.

`protected_storage` is `level × 300` and small on purpose: a full storage is a worthwhile raid target,
and one wave takes 30% of the unprotected rest.

## Dock, Hangar and crew

Two buildings house crews, each with its own places:

| Building | Effect            | Houses                                  | Level 1 | Level 5 | Level 10 | Level 20 |
| -------- | ----------------- | --------------------------------------- | ------: | ------: | -------: | -------: |
| Dock     | `dock_capacity`   | miners, salvagers, freighters, Settlers |      22 |     117 |      399 |    1,821 |
| Hangar   | `hangar_capacity` | fighters and bombers                    |      20 |     106 |      362 |    1,655 |

The places are `⌊(10 + 10 × level + (level − 1)²) × factor × (1 + 0.1 × (level − 1))⌋` with factor 1.1
for the Dock and 1.0 for the Hangar (`calculateCrewCapacity`). Costs and build times are the same.
Fleet Coordination raises both.

The role of a ship decides its building; `crewBuilding` in its definition says which. The two are
checked apart: a full Dock never blocks a Merlin, a full Hangar never blocks a Mole. An order with
ships of both needs room in both, otherwise nothing is built. Gifts and mission rewards follow the
same rule. Every ship takes the number of crew given in its definition. All existing ships count,
including traveling and locked ones, and so do all ships in the build queue. Production slots and the
build queue stay shared.

### Grounded ships

Bombers can lower the Dock or the Hangar below what the station owns. No ship is lost. A ship then only
starts if its crew together with the crews already in flight fits into the building:
`crew in flight + crew of the start ≤ capacity`. One check covers mining, transport, Settler, attack and
support. Ships in flight always come home, and docked ships keep defending.

- Mining groups send the part that fits; the rest waits at the Dock and goes back to work by itself after
  the repair (`asteroid_assignments.waiting_amount`).
- A repeating transport route waits as a whole.
- New ships need free places as always, so nothing is built until the building is repaired.

Building reserves the needed capacity atomically when the order is placed. Its completion only moves
the already reserved places from the queue to the fleet. Destroyed ships free their crew places
immediately. Crew is not a stored or consumable resource.

Warships follow one rule: small ships get more out of the resources (Merlin, Comet, Javelin: 75–85
attack per 1,000), capital ships more out of the crew (Ares 22.5, Horus 27, Reaper 33 attack per crew
place compared with 11–15 for the small ones). Early on, while resources are scarce, small ships pay
off; once the Hangar is full, large ones do. Capital ships need Capital Hulls.
