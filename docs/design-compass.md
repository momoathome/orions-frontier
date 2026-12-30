# Design compass

Status: decision on direction, basis for balancing and new systems.

## Vision

Tribal Wars in space: players spread out with several stations, exploit asteroids, hold territory and
destroy enemy stations. The live map shows the economy and the war like a factory you enjoy watching.

## Three pillars

1. **Territory and destruction (Tribal Wars).** PvP is core. Stations are not taken over but
   destroyed. A player with only one station can be out. Expansion is a survival strategy.
2. **Watching the factory (Factorio, Dyson Sphere Program).** Assignments run automatically and
   visibly. There is always a sensible next step.
3. **Every play style counts (Pennergame).** Looking in every 10 minutes, every few hours or once in
   the evening must each work. Active players win through combat and decisions, not through diligent
   clicking.

## Core loop

Explore → choose an asteroid → assign miners → resources flow → upgrade the station → found a new
station → defend or attack fields and stations → ranking.

Reward chain from the player's view: win battles and hold territory → station grows → rank rises.

## Rules for actions

Every player action needs:

- **a decision:** at least two sensible options (near and safe versus far and rich);
- **a visible result:** on the map, the station or the ranking;
- **a noticeable yield:** a delivery must count relative to the next goal.

Sending more miners to the same target is not a decision but execution.

## Session rhythm

| Play style      | Looks in      | What moves them forward                                       |
| --------------- | ------------- | ------------------------------------------------------------- |
| Active          | every 10–30m  | battles, raids, quick replanning, short upgrades              |
| Occasional      | every 2–4h    | new assignments for exhausted asteroids, medium upgrades      |
| Evening/morning | 1–2 × per day | storage lasts overnight, long upgrades, the defense is set up |

The lever: storage capacity (Warehouse) decides how long you can be away without losing income. So
players choose their own rhythm, similar to the collecting duration in Pennergame.

## Target numbers

Targets the balancing is measured against (for the starting phase, to be checked by playtest):

- One round trip of a starting miner covers about 15–30% of the next Core upgrade.
- With the starting fleet the first Core upgrade is affordable after about 10–15 minutes.
- A miner round trip takes about 15 minutes in the starting phase, matching the active rhythm.
- An occasional player can reach the second station after 1–2 days.
- A small asteroid lasts a starting miner at least one night, a large one a week or longer.
- A salvager mines more slowly than the miner of its class because wrecks are richer: Collector
  500/h (Mole 600, 250 cargo in 30 min), Reclaimer 1,400/h (Titan 1,600, 800 in 34 min).

Current state: A Mole brings 100 per round trip of about 13–18 minutes in the starting area (cargo
100, miningRate 600/h, 10 minutes of mining). Core level 2 costs 470 Carbon and 320 Titanium, level 3
costs 740 and 500. One delivery covers about 13% and 8% of that, which is below the target of 15–30%.
It stays that way because the rewards of the beginner missions fill the gap (decided on 2026-12-28).
Asteroid stocks were tripled along with the mining output, so that the starting area and the sector
last as long as before. Previously: 20 per round trip of about 8 minutes, about 5% of an upgrade.

Storage: Warehouse capacity now grows by a factor of 1.45 per level from 5,000 instead of linearly
from 1,500. Before, the next upgrade no longer fit into storage from level 11 on, a hard softlock, and
storage was full after about 2 hours at every level. Now it lasts at least 7–9 hours when it keeps
up with the fleet, and much longer at high levels (details in `docs/station-capacities.md`).

Playtest (2026-10-29, three seeds over 24 h and one seed over 72 h, 16 bots each): Mining output about
doubled compared with the July baseline, and storage loss fell from 12% to below 1% of the mined
amount. Bots found their second station after 31–52 hours (median 42), within the target range. The
third, however, follows only 12 hours later in the median, because the main station has grown a lot
by then. New colonies become stable within 19–74 minutes. Attacks only begin after the 24-hour
protection; the 72 h run had 57, of which 46 were won.

## Decisions

### Destroying a station

- Every station has an **integrity** of 100. At 0 it is destroyed.
- Only a **bomber** lowers integrity. It is expensive and slow and only has an effect if it survives
  the battle. So the defense has to fall first.
- Surviving bombers lower integrity by 20–35 per wave, with Siege Doctrine by up to 53 (fixed
  formula, see the [spec](./station-destruction.md)), so it takes several waves.
- Integrity regenerates slowly (proposal: +1 per hour). Destruction therefore needs coordinated
  attacks within a time window, and the defender has time to react.
- What remains is a debris field as after a battle: the stock and part of the resources built into
  the station.

### Asteroids

- For now asteroids are only sources of resources, not claims.
- Several players can mine the same asteroid. The competition is emptying it together.
- Warships do not fly to asteroids. Conflict happens at stations.
- "Holding territory" therefore means placing stations close to rich fields and defending them.

### Active players

- No mechanical yield bonus for being active. The only exception:
  [daily contracts](./daily-contracts.md), at most three per day and together about a sixth of a
  day's income.
- The advantage of active players comes only from being able to react: seeing incoming attacks and
  defending, replanning assignments, attacking opponents whose storage is full.
- For that, incoming attacks have to be visible early enough.

### Wrecks and planets

- **Stars** are purely visual, one star per sector from the seed, without any effect for now.
- **Wrecks and ancient structures** are created with the sector and behave like asteroids: whoever
  has them within scanner range can empty them completely. Several players may salvage at the same
  time. Salvagers are the role for wrecks and battle debris: salvage works like mining (assignment,
  mining at a mining rate, looping until empty), only without flying on to the next target
  automatically. Miners do not work wrecks and debris, salvagers do not work asteroids. All values
  are starting values, to be checked by playtest.
  - **Freighter wreck** (broken hull, drifting containers): 0–4 per sector, also in the starting
    world. Small ~5,000–15,000, medium ~15,000–40,000, large ~40,000–100,000 (five times as much
    since the [resource supply plan](./resource-supply-plan.md)). Three content classes:

    | Class     | Content                                                      | Share |
    | --------- | ------------------------------------------------------------ | ----- |
    | normal    | Carbon, Titanium, Hydrogenium                                | 70%   |
    | rare      | Kyber and/or Astatine, with one of the base resources absent | 25%   |
    | very rare | only Kyber and Astatine                                      | 5%    |

    Since the resource supply plan the classes also apply in the starting world.

  - **Station ruin** (ring segments, dead solar wings): in about 9% of the sectors outside the
    starting world, ~100,000, about 50% of it Kyber or Astatine. An ancient civilization mined the
    space around it: no asteroids appear within a radius of about 1,200 units.
  - **Ancient gate, megastructure** (huge broken ring, faint glow): in about 2% of the sectors
    outside the starting world, ~400,000, about 50% of it Kyber or Astatine. It stands alone: the
    sector has far fewer asteroids, 2–3 fields instead of 6–8 and half the background.
  - Ruin and megastructure exclude each other; freighters come on top in every sector.
  - Playtest: count over several seeds how many ruins and megastructures appear and how far they are
    from the starting world. Raised from 1% to 2% after measuring.
  - Looks as for asteroids: a `webp` sprite with a glow, and a field glow when zoomed out. About six
    new images.
    - Freighter: 3–4 variants (hull in two parts, container block, engine), angular and metal grey,
      rotating slowly. Glow by class: normal hardly any, rare in the color of the rare resource,
      very rare alternating between both colors.
    - Ruin: broken ring the size of a station with bent solar wings, dark. A faint veil of dust at
      the edge of the empty radius, and a blinking red warning light.
    - Megastructure: huge broken ring with a faintly pulsing glow inside, visible when zoomed out
      as well.
    - Open: whether a discovered sector with a megastructure glows faintly in public. Its existence
      would then be public sector metadata, but not its position; to be decided after the playtest.

  For comparison: a large asteroid holds 200,000–300,000. Technically a wreck is an asteroid with a
  form of its own (`asteroids.kind`), just like battle debris.

- **Planets** are a never-ending source of one base resource but yield less than asteroids. Every
  sector has 1–3 random planets, also in the starting world:
  - Ringed planet: purely visual, an existing belt field is drawn as a ring around it;
  - Ice planet: Hydrogenium;
  - Rocky planet: Carbon;
  - Lava planet: Titanium.

## Backlog

The only list of open work and ideas. Completed items state where they stand and keep their number as
long as other documents refer to it.

### Next

1. **Admin panel:** first the overview and the players, then feedback, balancing, the world and bots:
   [plan](./admin-panel-plan.md). Events such as the meteor shower follow with their feature.
2. **First deploy:** done, the game runs at <https://orionsfrontier.com>, and every merge to `main`
   goes live by itself (`deploy/README.md`). What the operator still has to settle is in
   [Ready for launch](./launch-readiness-plan.md#open-points). After that: also store backups outside
   the server.
3. **Look of the world** following [Wrecks and planets](#wrecks-and-planets) and the
   [implementation plan](./world-features-plan.md). Stars are done, planets have been removed for now
   (open whether they fit the philosophy of the game). The wreck system is finished: freighters,
   ruins and superstructures (Ancient Gate, Derelict Ark, Dyson Fragment) with three variants each,
   animation, salvage and an admin menu to find them.
   - **Images for all wreck structures:** done, all nine variants have painted images:
     [plan for the map](./map-first-impression-plan.md), slice 4.
4. **Fame and individuality:** awards in tiers (with a name of their own, not "medals") from the
   logbook data, dynamic titles visible to everyone (for example largest fleet, most research), a
   hall of fame of the greatest battles, a player profile with avatar and description. Hall of fame
   and titles first: [implementation plan](./hall-of-fame-plan.md). Achievements in five tiers are
   built: [plan and catalog](./achievements-plan.md).
5. **Daily contracts** from a galactic authority, to be claimed, and expiring. Confirmed as wanted on
   2026-12-29. Draft with open decisions: [spec](./daily-contracts.md).
6. **Bounties:** only on players who attacked you themselves, no free choice of target.
7. **Meteor shower:** New debris and asteroid fields appear at regular intervals to resupply the
   world. [Concept](./meteor-shower.md).
8. **[Making combat visible](./visible-combat.md):** done. When a fleet arrives at a station, the
   ships really shoot at each other on the map (muzzle flashes, hits, explosions, debris remains).
   It only displays the finished combat report, with no second combat calculation in the client.
9. **Bots use the Warp Drive:** So far bots always fly without warp. They should decide by flight
   time and Hydrogenium stock, as players do in the departure dialog.
10. **Overdrive (engineering research):** Speed up running jobs for buildings, research and ships in
    exchange for resources. The price is "1% time = 1% price" in the resource mix of the job, once
    per job. Later, Core items can serve as an alternative payment.
11. **Holding the Ancient Gate:** A long-term goal for alliances: capture an Ancient Gate and hold it
    against others. A permanent feature of the world, not an endgame. To be settled before building:
    - Today the gate is a wreck anyone can empty by salvage. A gate that can be held must not
      disappear.
    - So far warships only fight at stations ([Asteroids](#asteroids)). Does the gate itself become a
      target, or is it held by whoever defends a station next to it?
    - What holding it brings: fame, a title or an advantage. And what keeps the strongest alliance
      from holding it forever.
12. **Sound:** Quiet ambience on the map and a few short effects, for example for deliveries,
    departures and hits in the battle replay. Volume and mute in the settings; browsers only allow
    sound after the first input. Requested by players. The sounds must be license-free and
    royalty-free, fit space and not sound too synthetic. Open: where they come from.
13. **Notifications outside the tab:** attack, combat, research, free build slot, full storage and
    messages, each with its own sound. Done for desktop browsers, phones are still open:
    [implementation plan](./notifications-plan.md).
14. **Phones:** Make the game usable on narrow screens. First the top bar, where the station name,
    icons and resources overlap.
15. **Return report:** done. After at least 30 minutes away the game sums up the absence: battles, what
    was delivered, what was lost to full storage, what stalled and what was completed, each with a
    button to the next step: [implementation plan](./return-report-plan.md).
16. **Fleet templates:** Save fleet compositions under a name, pick them when launching, and repeat
    the last attack. To be settled: what happens when some of the ships are missing.
17. **Alliance help:** A member asks for help with a build or research they cannot afford yet, for
    example an upgrade for 2,500, 3,500 and 4,000. Help with resources, not a shorter build time. A
    deliberate exception to the [alliance plan](./alliance-plan.md), which rules out resources
    between players. Decided on 2026-12-29:
    - Several members can help with the same request, each gives as much as they like, up to what is
      missing.
    - The resources come out of the helper's storage and arrive at once, for now without a flight.
    - Against feeding a main account from second accounts: a limit per player and day, both for
      asking and for helping. The numbers are still open.
18. **Weekly alliance goal:** One shared goal per week that every play style can contribute to, for
    example mining, building or combat. Proposal: the reward is fame, not resources, so that large
    alliances do not grow even stronger. Open: kinds of goal and how it scales with the member count.
19. **Rename a station:** Players choose the name when founding, but cannot change it afterwards. Idea:
    part of a paid offer, since it is cosmetic and gives no advantage. Model and price are open.
    - **Already safe:** combat reports, flights and the logbook point to the station by its id and look
      the name up when they are opened. After a rename they still mean the right station and show the
      new name; position and id never change.
    - **To build:** only the owner renames, with the name rules of founding, checked on the server. Own
      windows show the new name at once, other players' maps with their next load.
    - **Recognizing a renamed station:** keep the earlier names, so that a report can say "New name
      (then: old name)". Otherwise a player looks for an attacker whose name is gone. A waiting time
      between two renames keeps players from hiding that way.
    - **Edge cases:** push messages already sent keep the old name. Two stations may share a name, so
      links always use the id. A destroyed station keeps its last name.
    - **Moderation:** the operator can change an offensive name for free, with an entry in the log of
      actions.
20. **Ship cards in the Fleet tab:** A click on a ship opens its card in place, with building on top and the
    stats below, so nobody has to scroll to build. Player feedback: [implementation plan](./fleet-cards-plan.md).

### Later, only when the need is proven

- **Core items from wrecks (on the bench, concept open):** Every wreck contains an item of some
  rarity that strengthens the station when placed in the Core (for example build time −20%, defense
  +50%). Open questions: who gets the item when salvaging, station or account, tradable or not, loss
  on destruction, number of slots. Items would work through the existing bonuses, not through a
  second calculation; the caps still apply.
- Feedback without toasts: The result of an action appears nicely and visibly where it happened
  (station, map, panel) instead of as a pop-up at the edge.
- Ranking: your own rank with neighbors ±3 and the climb over the last three days.

- More resources, buildings or ship classes before the basic rhythm is right.
- Station visuals: landing pads, solar and radiator wings, traffic per ship class.
- Trade, upkeep.
- Radar: stealth, radar log (see `docs/scanner-visibility.md`).
- Address book, spread out instead of a list of its own: player names are clickable everywhere
  (alliance, messages, combat reports) and the camera moves to the station on the map.
- Wormholes as a fast connection between distant sectors.
- Mobile Platforms as a possible tier 5 research, concept open.
