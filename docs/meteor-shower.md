# Concept: meteor shower

Status: concept from 2026-12-24, none of it is built. Backlog item 7 in the
[design compass](./design-compass.md#backlog).

## Goal

An announced event in the sector: a meteor stream passes through and leaves new asteroids behind. It
brings replenishment to old sectors and gives all neighbors a reason to change their plans at the same
time.

## Does the game need the replenishment?

Not right away. A sector holds around 9 million resources for usually 6–7 stations. In the playtests a
bot mines 26,000–55,000 per day on average. At 40,000 per station a full sector lasts **about 35 days**
on paper, less with larger fleets. Asteroids that are easy to reach run empty earlier.

It follows that:

- In the first weeks the shower is an **event**, after that it becomes **supply**.
- It must **not completely replace** consumption. Colonies and new sectors should remain the real way to
  more resources.
- It deliberately lifts the sentence from [world generation](./world-generation.md) that asteroids are
  not replaced. The sentence is adjusted with the implementation.

## Flow

1. **Announcement, 12 hours ahead.** The path appears on the map: a wide, faintly glowing strip across
   the sector with a countdown. Twelve hours so that someone who looks in every morning and evening also
   learns about it.
2. **Impact, about 10 minutes.** Trails of fire move along the path. The asteroids are created all at
   once at the announced time, the map fades them in one after another.
3. **Harvest.** From now on they are normal asteroids: minable by every miner, visible by the normal
   scanner rules, there until they are empty.
4. **Afterglow.** The new chunks glow for one day so that they can be recognized.

**No damage.** The shower hits no stations, no ships and no existing asteroids. Losses that nobody can do
anything about mostly punish players who are not there at the moment.

## Which decision arises

According to the compass every action needs a decision. Here there are three:

- **Change plans or stay:** pull miners off the safe, close asteroid or not.
- **Prepare:** use the twelve hours to build miners, empty the storage or upgrade the scanner to cover
  the path.
- **Share or crowd:** The path lies between several stations. Whoever sends more miners gets more.
  Whoever strips their fleet for it or fills their storage becomes a worthwhile raid target.

The competition is emptying them together, as before. Asteroids belong to nobody, and combat ships still
do not fly there.

## Contents

A shower brings about **800,000 resources**, just under a tenth of a fresh sector.

| Part               | Number | Size   | each            | Purpose                                    |
| ------------------ | ------ | ------ | --------------- | ------------------------------------------ |
| Scattered chunks   | 10–14  | small  | 2,700–4,800     | quick loot for small fleets                |
| Chunks             | 6–8    | medium | 12,000–21,000   | worthwhile for everyone                    |
| **Core fragments** | 2–3    | large  | 200,000–300,000 | the main prize, enough for several players |

- **Basic resources** everywhere, one of them as the focus of each shower. The announcement names it.
- **Rare resources:** One of the core fragments carries a secondary vein of Kyber or Astatine. As
  everywhere, it stays invisible without the matching research.
- **Only miners,** no Salvagers. Debris fields, as mentioned in the backlog, remain the result of combat.

## Where and how often

- **Rhythm:** Every inhabited sector gets a shower about every 6 days. That is around 130,000 a day,
  **half** of what a full sector consumes by the calculation above.
- **Staggered:** Sectors have different times, also at different times of day. In a starting world with
  nine inhabited sectors, more than one shower falls per day on average.
- **First shower** 3 days after the first station in the sector at the earliest. Before that there is
  enough.
- **Uninhabited sectors** get none, otherwise the world grows without benefit.
- **Full sector:** If the reserves are still above 90% of the original, the shower is smaller, only
  scattered chunks and chunks. This keeps the event without overfilling the sector.
- **Path:** Of several candidates, the one wins that is a similar distance from as many stations as
  possible. No chunk lies closer than 800 to a station slot, core fragments never closer than 1,600, as
  with normal generation.

## For every play style

| Play style      | What they get out of it                                                               |
| --------------- | ------------------------------------------------------------------------------------- |
| Active          | at the impact immediately, takes the small and close chunks                           |
| Casual          | sees the announcement in time, changes plans during a visit                           |
| Evening/morning | core fragments last for days; whoever comes twelve hours later still finds most of it |
| Beginner        | small chunks that one Mole can handle                                                 |
| Many stations   | more chances for showers, but each only in its own sector                             |

## Visibility

- **Path, time and focus** are public for everyone who knows the sector, like the station slots.
- **The chunks** follow the asteroid rules: position visible everywhere, contents only inside the scanner
  circle.
- **Message:** Whoever has a station in the sector gets a logbook entry at the announcement and at the
  impact and an entry in the situation overview. No window that pops up.

## Edge cases

| Case                                     | Behavior                                                           |
| ---------------------------------------- | ------------------------------------------------------------------ |
| Server offline at the impact             | The asteroids are created at the next tick, exactly once           |
| A station is founded during the 12 hours | The path keeps its distance from all slots anyway, also free ones  |
| Last station in the sector destroyed     | The announced shower takes place, the next one does not            |
| The path hits an existing asteroid       | The chunk moves aside or is dropped, distance 200                  |
| Automatic rerouting of miners            | Finds new chunks like any other asteroid                           |
| Bots                                     | See new asteroids like players, need no new logic in the first cut |

## Technology

- **Table** `meteor_showers` with sector, running number, focus, path, announcement, impact and
  completion. Unique per sector and number so that the same shower is never planned twice. The owner is
  the module `map`. Migration and schema export are part of it.
- **Planning** in the world tick: if an inhabited sector has no open shower, the next one is created.
  Time, path and contents follow from world seed, sector and number. What depends on the state, that is,
  a smaller or normal shower, is fixed at the announcement.
- **Impact** in one transaction: lock the row, insert asteroids with the existing generator, complete.
  Time always from the execution context so that time-lapse and playtest are correct.
- **Display:** path and countdown in the `SectorLayer`, trails of fire as a small layer of their own.
- **Admin:** “Trigger shower here” only in development, next to the existing wreck menu.
- **Tests:** same seed, same shower; simultaneous ticks create it once; restart between announcement and
  impact; distances to slots; uninhabited sectors stay empty.
- **Playtest over 14 days** with and without showers: reserves per sector, mining per station, time of the
  first colony. The showers must not delay it.

## Implementation in slices

1. **Rules and generator:** path and contents as a pure function, plus a report over many seeds.
2. **Table, planning, impact** with integration tests and an admin trigger.
3. **Map and messages:** path, countdown, trails of fire, afterglow, logbook.
4. **Playtest** and adjusting the numbers.

Possible later: a rare large shower across several sectors with a massive core fragment, or a shared
alliance goal.

## Decisions

Confirmed on 2026-12-24: the shower causes **no damage**.

## Open questions

1. **Permanent or fleeting?** Proposal: the chunks stay until they are empty. Alternatively, remains burn
   up after three days; that would be more of a race and less replenishment.
2. **Amount:** Is half of the consumption right? Less pushes harder towards colonies, more makes old
   sectors permanently comfortable.
