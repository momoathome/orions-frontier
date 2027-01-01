# Implementation plan: rename and move stations in the admin panel

Status (2027-01-01): implemented. Extends the [admin panel](./admin-panel-plan.md#actions).

## Goal

The operator can change the name of a station and put a station on another free slot, without SQL on the server. Typical cases: a
name that is not acceptable, or a station that stands in the wrong place. Renaming by the player is a separate idea and not part of
this plan.

## Rules for both actions

- An entry in `admin_actions` in the same transaction. They ask for neither a reason nor the password again
  (decided on 2027-01-01): the panel already needs the admin login.
- **Which stations:** every standing station, of players, bots and the admin. Both actions work on the admin's own stations too.
- **The player is told.** A station that suddenly has another name or place looks like a bug. Both actions write a logbook entry,
  which the return report shows as well. The entry says what changed.
- The open tabs of the owner reload at once through a new event `stations_changed`. Other players see the change the next time
  their map loads.

## Rename

- Same rules as at the founding: trimmed, 1 to 128 characters. Two stations may have the same name. The same name again is refused.
- Combat reports, flights and links use the ID of the station and show the new name by themselves. Push messages already sent keep
  the old one.

## Move

### Target

- **Only a free station slot**, not any coordinate. Slots keep the room around a station and its distance to others, and everything
  that looks for free places already uses them. The old slot becomes free.
- **One station per player and sector** stays. A sector is refused if another station of the owner stands there or a settler of
  theirs is on its way to it. Another slot in the same sector is fine.
- If no slot is free, the move is refused. It does not open a new sector.

### What happens to work under way

| What                                                     | Rule                                                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Buildings, research, ship orders, storage, integrity     | Unchanged                                                                                               |
| **Mining groups of the station**                         | End at once: the ships are docked, and their load goes into the storage as far as it fits               |
| **Attacks on the station, or sent from it**              | The move is refused until they are over; the window names the time at which the last known flight lands |
| Transports, support fleets and relocations, both ways    | Fly on and arrive at the planned time. They know their station by ID, so they land at the new place     |
| Trade routes                                             | Stay. From the next leg on they fly the new distance                                                    |
| Fleets stationed at the station, or sent from it to help | Stay. The flight home is calculated from the new position                                               |
| Expeditions and settlers sent from the station           | Fly on and arrive at the planned time                                                                   |
| Scanner                                                  | Moves along, also for the alliance                                                                      |
| Attack protection                                        | Unchanged, not renewed                                                                                  |

- **Why mining ends:** A group would otherwise shuttle between its old asteroid and the new place for good, possibly across many
  sectors, and a warping group would burn Hydrogenium for it. A recall is not enough, because the way home would already be the long
  one. The load was taken from the asteroid before, so nothing is created.
- **Why attacks block:** The attacker chose target and flight time by the old place. Each attack is over after a limited time, so the
  operator can wait. Somebody who attacks again and again can delay a move; then the operator picks a gap.
- No starter pocket is created at the new place, otherwise a move would add resources to the world.

## Technology

- **Routes,** both behind `authenticateAdmin`:
  - `POST /admin/stations/:id/actions` with `rename_station` (`name`) or `move_station` (`slotId`).
  - `GET /admin/stations/:id/move-targets`: the allowed free slots with sector, position and distance, and until when attacks block.
- **Shared types:** Split `adminActions` into account and station actions, so the account route does not accept the new ones and the
  reverse. The log shows both.
- **Migration:** `admin_actions` gets `station_id`, `previous_x` and `previous_y`, all nullable; `reason` becomes nullable. `previous_name` grows from 50 to 128
  characters, because station names are longer than player names. Number: the next free one, currently 0057.
- **Service:** New file `services/admin/station-actions.ts`. `admin` is in layer 8 and may call `station`, `map`, `fleet`, `missions`,
  `combat` and `auth` through their `index.ts`. New exports needed: writing the log entry from `auth`, a check for open attacks from
  `combat`, and `hasTravelingWorldMission` from `missions`.
- **Move, in one transaction:**
  1. Lock the owner's world missions (`lockUserWorldMissions`), so no settler starts or lands in between.
  2. Lock the traveling mining trips, then the station. This is the order of the tick, which claims a trip before its station; the
     reverse could deadlock. Read the trips again after the station lock, in case a group left in between.
  3. Check: standing, allowed owner, no open attack.
  4. `lockStationCreation`, then lock the free slot. Somebody else may have taken it: answer `slot_taken`, like at the founding.
  5. End the mining groups: cancel the trips, credit the loads, release the ships, delete the assignments. An asteroid that is empty
     and has no other group must be removed here (`deleteMinedOutAsteroid`), because normally the returning group does that.
  6. `releaseSpawnSlots` before `assignSpawnSlot`, because a station can hold only one slot.
  7. Update `x`, `y`, `sector_id`, `chunk_x` and `chunk_y` **together**. The map searches by chunk, so a forgotten one makes the
     station invisible.
  8. `touchAllianceCoverage`, logbook entry, admin log.
- **After the transaction:** send `stations_changed`. The cached player list stays: it holds neither names nor places of stations.
- **Logbook:** New type `station_changed_by_operator` with `renamed` or `moved`, added to the types of the return report.

## Interface

- **Player page, tab Empire:** each station block gets “Rename station” and “Move station”.
- **Sector page:** the same two buttons per row in “Active stations”. This is the only way to stations of bots, which have no page.
- Both use the window of the account actions as a shared component.
- **Move window:** choose a sector, then one of its free slots, nearest first, with a link to the map. It names the number of mining
  groups that will end. While attacks block, it shows until when instead of the slots.
- The log stays on the Account tab, also for the admin's own account, which has no account buttons. It shows the station with its old name or old position. Actions on bots are stored, but no page
  shows them yet.

## Slices

Each one can go live alone.

1. **Rename:** migration, route, log, logbook entry, event, buttons in both places.
2. **Move:** list of targets, transaction, window.

## Checks

- Integration, rename: destroyed station, same name; log and logbook entry are written; the order of the
  player's stations stays.
- Integration, move:
  - Position, sector, chunk and slot fit together, the old slot is free, and the scanner sees the new surroundings.
  - Mining groups on the way out, working and on the way back end with ships docked and loads credited once. An emptied asteroid is
    gone.
  - Refused: taken or reserved slot, sector with another station or a settler of the owner, attack in either direction.
  - A transport under way arrives on time, and its return flight starts.
  - Two moves to the same slot at the same time: exactly one succeeds. A move while the tick settles a mining return: the load
    arrives exactly once.
- The existing test that walks over all routes under `/admin` covers the access.
- Browser: as the admin plan describes, in a throwaway instance with an admin account.

## Known limits

- Flights under way still show the old place on the map until they land. The line of a settler or a drone jumps at the move, because
  its start is read from the station.
- An attack launched in the same moment as the move can slip through the check. It lands on time and is fought at the new place.
- Older combat reports lead to the new position, because they read it from the station. Debris stays where the battle was.
- Loads that do not fit into the storage are lost, and loads of ended groups do not count for missions or achievements.
