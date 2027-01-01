# Admin: the whole log and stuck flights

Status (2027-01-01): implemented. Part of the [admin panel](./admin-panel-plan.md).

## Goal

The operator sees every action in one place and repairs a stuck flight in the panel instead of in the database.

## The whole log

- The area **Log** lists all of `admin_actions`, newest first, 50 per page. Players and alliances link to their page.
- It also shows actions on stations of bots. They were stored before, but bots have no page that could show them.
- Entries about a player still disappear with the account.

## Stuck flights

A flight that cannot be settled is tried again after 2, 4, 8 … seconds, at most after an hour. The list of failing flights now has two
actions for each of them:

- **Try again** clears the waiting time, so the next tick tries at once. It only helps once the cause is gone, for example after an
  update. The number of failures stays, because it still tells how long the flight was stuck.
- **Bring home** ends the flight. The ships dock at their own station at once, and what they carry is stored as far as it fits:

| Flight       | What ends with it                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Mining       | The job of this group; an asteroid that is empty by then disappears as usual.                                                         |
| Transport    | A standing route. Cargo still on board goes back to the station it came from.                                                         |
| Attack       | An attack that was not fought yet is called off. After the battle the survivors and the loot arrive.                                  |
| Support      | The garrison of this fleet.                                                                                                           |
| Expedition   | The drone is given up, and the basic price of a drone is refunded.                                                                    |
| Colonization | The colony is not founded and its slot is free again. Settler and cargo return, to another station of the owner if the first is gone. |
| Relocation   | Nothing; the ships are at their new station.                                                                                          |

- **Only flights that failed at least once** can be repaired. A healthy flight is no tool for interfering in the game.
- **At most once.** The repair claims the flight like an arrival does, so a landing at the same moment wins or loses as a whole.
- **Log and logbook:** both actions are in the log; the owner finds an ended flight in the logbook and in the return report.

## Technology

- **Migration `0060_flight_actions`:** column `flight`, the kind of flight.
- **Routes:** `GET /admin/actions`, `POST /admin/world/flights/:id/actions`.
- Ending a trip lives in `transport`, ending a world mission in `missions`, next to their arrivals.

## Known limits

- If a broken record also stops the way home, the window shows the error, and the database still has to be repaired by hand.
- A refunded drone keeps its doubling of the next price.
- Cargo that does not fit is lost, as with every arrival.

## Checks

- Integration: each kind of flight comes home once, with its ships and its load; the same at the moment of its arrival.
- Integration: a new try keeps the count; healthy, finished and unknown flights are refused.
- Browser: the list, both windows and the log.
