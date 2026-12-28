# Station capacities

## Storage

The Warehouse's `storage_capacity` applies separately to each resource of a station. Returns from
mining, salvage and raids store at most the space that is still free. Excess cargo is lost and does
not count towards the displayed delivery rate.

A running Warehouse upgrade raises the capacity only when it completes. Existing stock above the limit
is kept but receives nothing more until spending makes room again.

The capacity grows exponentially like the upgrade costs: `5000 × 1.45^(level − 1)`, rounded to 100
(level 1: 5,000, level 5: 22,100, level 10: 141,700, level 20: 5,820,500). Two rules follow from this:

- The next upgrade of every building at the same level always fits into storage. Core level 20 needs
  1,680,550 Carbon, the Warehouse at level 19 holds 4,014,200. A unit test guards this.
- A station whose Warehouse keeps up with Core and Hangar can be left alone overnight. With three
  Moles (the state after mission 4) on two resources (about 570/h each), level 1 lasts just under 9
  hours. Players who let the Warehouse fall behind the fleet have to look in more often.

`protected_storage` is `level × 300` and small on purpose: a full storage is a worthwhile raid target,
and one wave takes 30% of the unprotected rest.

## Hangar and crew

`hangar_capacity` means crew places:
`⌊(10 + 10 × level + (level − 1)²) × 1.25 × (1 + 0.1 × (level − 1))⌋` (level 1: 25, level 5: 133,
level 10: 453, level 20: 2069). Every ship takes the number of crew given in its definition. All
existing ships count, including traveling and locked ones, and so do all ships in the build queue.

Building reserves the needed capacity atomically when the order is placed. Its completion only moves
the already reserved places from the queue to the fleet. Destroyed ships free their crew places
immediately. Crew is not a stored or consumable resource.

Warships follow one rule: small ships get more out of the resources (Merlin, Comet, Javelin: 75–85
attack per 1,000), capital ships more out of the crew (Ares 22.5, Horus 27, Reaper 33 attack per crew
place compared with 11–15 for the small ones). Early on, while resources are scarce, small ships pay
off; once the Hangar is full, large ones do. Capital ships need Capital Hulls.
