# Umsetzungsplan: Sektoren, Stationsplätze, Expedition und Kolonie

Status: Plan für die [Spec](./sector-expansion.md), noch nicht begonnen.

## Arbeitsweise: Red → Green → Refactor

Jeder Schritt ist ein Zyklus:

1. **Red:** genau einen fokussierten Test schreiben und laufen lassen. Er muss aus dem erwarteten
   Grund scheitern (falscher Wert, fehlende Funktion), nicht an Tippfehlern oder Setup.
2. **Green:** die kleinste Änderung, die den Test grün macht. Nichts für spätere Schritte.
3. **Refactor:** bei grünen Tests aufräumen. Vor allem alten Code löschen, den die Spec abschafft.
   Danach müssen alle Tests des Bereichs grün bleiben.

Regeln:

- Ein Test, der sofort grün ist, sichert bestehendes Verhalten ab. Er bleibt als Regressionstest.
  Damit er nicht falsch grün ist, einmal kurz die Implementierung brechen und Rot sehen.
- Ein bestehender Test, der eine abgeschaffte Regel prüft, wird im Red-Schritt umgeschrieben, nicht
  erst im Refactor gelöscht.
- Committet wird nach jedem grünen Zyklus inklusive Refactor, nie ein roter Stand.
- Am Ende jeder Scheibe: `npm run check`, die Tests der Scheibe, dann `npm run verify`
  (AGENTS.md: neue Mechanik).

Testbefehle:

| Ebene       | Befehl                                                             |
| ----------- | ------------------------------------------------------------------ |
| API Unit    | `npm run test:unit --workspace @orions-frontier/api`               |
| API Integr. | `npm run test:integration` (Docker, PostgreSQL)                    |
| Frontend    | `npm run test:unit --workspace @orions-frontier/frontend` (Vitest) |
| E2E         | `npm run test:e2e`                                                 |
| Einzeldatei | `node --import tsx --test apps/api/test/unit/sector-gen.test.ts`   |

## Scheibe 1: Ein Sektortyp und Stationsplätze

Spec §1, §2, §8. Neue Unit-Datei `apps/api/test/unit/sector-gen.test.ts`.

**1.1 Feldzahl aus dem Seed**

- Red: Für viele Koordinaten liefert `generateSector` 3, 4 oder 5 Felder mit je 12 Asteroiden und
  48, 40 oder 30 Hintergrund-Asteroiden. Derselbe Seed liefert dasselbe Ergebnis. Alle drei
  Feldzahlen kommen vor.
- Green: Feldzahl aus dem Sektor-RNG, `DISTRIBUTION` in `world-config.ts` als Tabelle nach Feldzahl
  statt nach Rolle.
- Refactor: Parameter `role` aus `generateSector` entfernen.

**1.2 Seltener Schwerpunkt**

- Red: Über ein festes Koordinatenraster haben 20–30 % der Sektoren einen Schwerpunkt, Sorte nach
  `rareResourceForSector`. Kein Sektor mit `|x|, |y| <= INITIAL_SECTOR_RADIUS` hat einen.
- Green: Wurf aus dem Sektor-RNG, Ausnahme für die Startwelt.
- Refactor: keiner erwartet.

**1.3 6–8 Plätze mit Raum für die Startertasche**

- Red: Jeder Sektor hat 6–8 Plätze innerhalb der Sektorgrenze, deterministisch. Kein Feld- oder
  Hintergrund-Asteroid liegt näher als `STARTER_POCKET.MAX_DIST + ASTEROID_MIN_DISTANCE` an einem
  Platz. Plätze halten Abstand zueinander. Zweiter Test: `generateStarterPocket` findet an jedem
  Platz seine 5 Asteroiden.
- Green: `generateSpawnSlots` neu. Plätze zuerst setzen (Kandidaten nah an Feldzentren, Freiraum
  prüfen), danach Hintergrund und Felder mit dem bestehenden `isOutsideSpawnZones` darum herum.
- Refactor: Raster für Settlement und `return []` für Frontier entfernen.

**1.4 Schema und Welt**

- Red (Integration, `world-generation.behavior.test.ts`): `ensureSector` legt für jeden Sektor 6–8
  freie Plätze an. Die beiden alten Tests zu Settlement-Slots und Frontier-Umwandlung werden durch
  diesen ersetzt.
- Green: Migration `0026_sector_slots.sql` mit Journal-Eintrag und Schema-Export in
  `lib/db/schema/index.ts`:
  - `sectors.role` und `sectors_role_idx` entfernen;
  - `spawn_slots.slot_type` entfernen;
  - `spawn_slots.reserved_by_mission_id` (uuid, nullable, Referenz auf `world_missions`) für §2
    und Scheibe 4 hinzufügen;
  - die Migration verwirft bestehende Welt- und Spielerdaten (Spec §8).
- Refactor: `settleFrontierSector`, `settleFrontier` im Sektor-Repository, `SectorRole`,
  `KnownSector.role`, Rollen in `world-checksum.ts` und `world-report.ts` löschen.
  `openNextSettlementSector` wird zu `openSectorNearCenter`. `STATION_CAPACITY` und
  `BOTS_PER_SETTLEMENT` bleiben bis Scheibe 2.

Prüfen: `npm run world:report` auf frischer Welt, Augenschein auf der Karte.

## Scheibe 2: Startplatzwahl und Bots

Spec §3, §4.

**2.1 Freie Plätze mit Vorauswahl**

- Red (API-Test): `GET /world/spawn-slots` liefert für einen Spieler ohne Station alle freien Plätze
  und markiert als Vorauswahl den Platz nächst am Zentrum. Belegte und reservierte Plätze sind nicht
  frei.
- Green: Route, Service in `services/map`, Repository-Abfrage, Payload in `packages/shared`.

**2.2 Gründung auf gewähltem Platz**

- Red (Integration, `write-concurrency.behavior.test.ts`): Zwei Neuspieler gründen gleichzeitig auf
  demselben Platz. Genau einer gelingt, der andere bekommt `CONFLICT`, und es entsteht genau eine
  Startertasche.
- Green: `POST /stations` nimmt optional `slotId`. `createStation` sperrt diesen Platz mit
  `FOR UPDATE`, wenn er frei und nicht reserviert ist. Ohne `slotId` gilt die Vorauswahl, damit
  Playtest und Fixtures weiterlaufen.
- Refactor: `findFreeSpawnSlotForUpdate` nutzt dieselbe Abfrage wie 2.1.

**2.3 Kein freier Platz**

- Red: Sind alle Plätze belegt, öffnet die Gründung einen neuen Sektor neben einem bekannten,
  möglichst nah am Zentrum, und der Spieler landet dort.
- Green: `openSectorNearCenter` aus 1.4 im Fallback aufrufen.

**2.4 Kein Vorteil in der Startansicht**

- Red (Integration, `scanner-visibility.behavior.test.ts`): Ein Spieler ohne Station bekommt aus
  `GET /world/chunks` und `GET /world/trips` keine Asteroidendetails, keine Trümmer und keine
  Flotten.
- Erwartung: Das ist wahrscheinlich schon grün (keine Station ergibt keine Abdeckung). Der Test
  bleibt als Absicherung und wird einmal durch Brechen der Implementierung rot geprüft.

**2.5 Bots pro Neuspieler**

- Red (Integration, `world-generation.behavior.test.ts`):
  - Ein Neuspieler in einem Sektor mit genügend freien Plätzen erzeugt 1–2 Bots im selben Sektor,
    die Zahl deterministisch aus Welt-Seed und Benutzer-ID.
  - Mit einem freien Restplatz entsteht höchstens 1 Bot, ohne freien Platz keiner, und es öffnet
    sich kein Sektor.
  - Gründung durch Kolonie oder Neustart nach Verlust erzeugt keinen Bot.
- Green: `seedBotsForSector` in `services/bot/provision.ts` auf freie Plätze des Sektors umstellen.
  Aufruf bleibt in `post-station.ts`, nur bei Erstgründung.
- Refactor: `BOTS_PER_SETTLEMENT`, `STATION_CAPACITY`, Bot-Slot-Abfragen im Sektor-Repository und
  `seedBotsForOccupiedSectors` löschen, falls ungenutzt. Playtest-Population prüfen
  (`playtest-population.test.ts`).

**2.6 Frontend: Startplatz wählen**

- Red (Vitest): reine Funktion für die Startansicht, etwa `pickInitialSlot(slots)`, liefert die
  Vorauswahl und fällt nach einem `CONFLICT` auf die neue Vorauswahl zurück.
- Green: `FoundStationForm.vue` zeigt die Karte mit Platzmarkern (gemeinsame Ebene, siehe 5.2), Name
  und „Hier starten“.
- E2E: `smoke.e2e.ts` registriert, wählt den vorausgewählten Platz und sieht die Station.

## Scheibe 3: Voyager-Drohne

Spec §5.

**3.1 Start kostet Ressourcen und bindet kein Schiff**

- Red (Integration, `world-mission.behavior.test.ts`): Eine Expedition bucht 400 H, 150 C und 150 T
  ab, die Schiffe der Station bleiben unverändert. Mit zu wenig Ressourcen wird sie abgelehnt und
  nichts ändert sich.
- Green: `VOYAGER_DRONE` (Kosten, Tempo 150) in `game-config`. `startExpedition` bucht die Kosten
  in der Transaktion ab, statt `lockAvailableShip` aufzurufen. Migration `0027_one_way_missions.sql`:
  `world_missions.station_spacecraft_id` entfernen, beide Missionen sind einweg.

**3.2 Einweg und idempotent**

- Red: Bei Ankunft entsteht der Sektor genau einmal, die Mission endet mit `arrived` und hat keinen
  Rückflug. Den bestehenden Test „simultaneous expeditions“ auf Drohnen umstellen.
- Green: `reachExpeditionTarget` setzt `arrived`.
- Refactor: Status `returning` und der Rückflugpfad entfallen, wenn sonst niemand sie nutzt.

**3.3 Limit**

- Red: Mit Frontier Charter 0 wird die zweite gleichzeitige Drohne abgelehnt. Nach Ankunft der
  ersten ist wieder eine erlaubt.
- Green: `worldMissionLimits` zählt fliegende Expeditionen, vermutlich schon so. Sonst anpassen.

**3.4 Bots**

- Red (`goal-driven.test.ts` und `world-mission.behavior.test.ts`): Das Erkundungsziel des Bots
  braucht kein freies Schiff mehr, sondern die Drohnenkosten.
- Green: `generateExploreSectorCandidate` und `stepExploreSector` in `bot/goals/expansion.ts`.
- Refactor: `hasAvailableMissionShip` und `prepareMobileSupportShip` löschen, falls nur noch die
  Kolonie sie braucht.

## Scheibe 4: Kolonieschiff

Spec §6.

**4.1 Schiff und Freischaltung**

- Red (Integration, `building-effects.behavior.test.ts` oder `research-effects`): `settler` ist ohne
  Colony Logistics 1 oder ohne Shipyard 4 nicht baubar, mit beidem schon.
- Green: `settler` mit Rolle `colony` und den Werten aus der Spec in `spacecrafts.ts`. Rolle `colony`
  in den Shared-Typen. Kampf, Mining und Bergung ignorieren die Rolle (Tests der Bereiche laufen
  lassen).

**4.2 Start: Platz, Fracht, Reservierung**

- Red, je ein Test:
  - Fracht wird atomar abgebucht, ein `settler` wird verbraucht, der Platz ist reserviert.
  - Weniger als die Mindestfracht (250 C, 300 T, 275 H) wird abgelehnt.
  - Mehr als 2.000 Fracht oder mehr als der Lagerbestand wird abgelehnt. In beiden Fällen ändert
    sich nichts.
  - Ohne freien `settler` wird abgelehnt.
- Green: `startColonization` nimmt `slotId` und `cargo`. Platz `FOR UPDATE` sperren und
  `reserved_by_mission_id` setzen. Migration `0028_colony_cargo.sql`: `world_missions.target_slot_id`
  und Fracht-Spalten (eine pro Ressource, wie `station_resources`). `MIN_COLONY_CARGO` in
  `game-config` aus `INITIAL_RESOURCES` ableiten, damit beide nicht auseinanderlaufen.
- Refactor: `findColonyPosition`, `hasColonyPosition`, die Zufallsposition und `targetX/targetY` für
  Kolonien löschen.

**4.3 Wettlauf um denselben Platz**

- Red (`write-concurrency.behavior.test.ts`): Zwei Kolonieschiffe starten gleichzeitig auf denselben
  Platz. Genau eines startet, beim anderen bleiben Fracht und Schiff zu Hause. Den bestehenden Test
  „active colonization missions reserve their target position“ ersetzen.
- Green: ergibt sich aus 4.2. Sonst die Sperrreihenfolge korrigieren.

**4.4 Ankunft**

- Red: Die Station entsteht auf dem Platz mit genau der Fracht als Bestand (gedeckelt durch das
  Lager), ohne Schiffe. Der Platz ist belegt, die Reservierung gelöscht. Der bestehende Test
  „colonization transfers a miner“ wird umgeschrieben.
- Green: `foundColony` mit Fracht statt leerem Bestand und ohne Miner-Transfer.

**4.5 Ursprung vernichtet**

- Red: Wird die Ursprungsstation während des Flugs vernichtet (`destroyedAt` gesetzt), entsteht die
  Kolonie trotzdem.
- Erwartung: Wahrscheinlich grün, weil Vernichtung nur `destroyedAt` setzt und kein Löschen auslöst
  (der Cascade auf `origin_station_id` greift nicht). Einmal rot prüfen.

**4.6 Keine steigenden Kosten**

- Red: Den Test „a colony in flight raises the price of the next one“ umdrehen. Die zweite Kolonie
  kostet nur ein weiteres Schiff, das Stationslimit greift weiterhin.
- Green und Refactor: `COLONIZATION_COST`, `calculateColonizationCost` und
  `FrontierResponse.colonization.cost` löschen, dazu die Aufrufer in Bot-Zielen und Frontend.

**4.7 Bots kolonisieren**

- Red (`goal-driven.test.ts`, dann „bot expedition and colonization use the same travel and resource
  rules“): Der Bot baut einen `settler`, wählt einen freien Platz nah an einem Feld und sendet die
  Mindestfracht über denselben Service.
- Green: `colonizationCost` und `canAffordColony` in `expansion.ts` rechnen Schiffspreis plus
  Mindestfracht. `stepEstablishColony` baut zuerst das Schiff und gibt dann `slotId` und Fracht mit.
- Refactor: `prepareMobileSupportShip` und Miner-Vorbereitung für Kolonien löschen.

## Scheibe 5: Karte

Spec §7.

**5.1 Sektoren und Plätze in der Welt-API**

- Red (API-Test): `GET /world/sectors` liefert alle bekannten Sektoren mit Grenzen, ihre Plätze mit
  Zustand (frei, reserviert, belegt) und den Ring unbekannter Nachbarn. Es gibt keine Mission-IDs
  oder Besitzer reservierter Plätze.
- Green: Payload in `shared`, Service in `services/map`. `GET /world/frontier` liefert danach nur
  noch die Limits.

**5.2 Ebenen auf der Karte**

- Red (Vitest): reine Helfer, etwa `sectorBounds(sector)` und `slotMarkerState(slot)`, und die
  Vorbelegung des Lade-Modals: `defaultColonyCargo()` ergibt die Mindestfracht,
  `validateColonyCargo` meldet zu wenig, zu viel Fracht und fehlenden Bestand.
- Green: `SectorLayer` (Grenzen, Nebel-Kachel mit Drohnen-Klick) und `SlotLayer` in
  `features/map/world`, im `WorldRenderer` registriert wie die übrigen Ebenen. Modal „Kolonie
  gründen“ mit Flugzeit, Fracht und Fehlern vom Server.
- Refactor: Listen in `FrontierTab.vue` entfernen, nur laufende Missionen bleiben.
- E2E: `smoke.e2e.ts` um Drohne starten und Kolonie-Modal öffnen erweitern, soweit ohne lange
  Wartezeit möglich.

Optional, ohne Mehraufwand: die Zielstation eines eingehenden Angriffs über `SlotLayer` oder
`StationLayer` markieren (Backlog-Punkt 1).

## Abschluss

- `docs/world-generation.md`, `docs/scanner-visibility.md` (Abschnitt Frontier) und
  `docs/research.md` auf den neuen Stand bringen. Die Spec auf „umgesetzt“ setzen.
- `npm run verify`.
- Danach `npm run playtest:baseline` (72 h) als Backlog-Punkt 3. Messen: Zeit bis zur zweiten und
  dritten Station, Drohnen pro Bot, Anteil der Kolonien mit Mindestfracht und neu geöffnete Sektoren.

## Abweichungen

Stand nach der Umsetzung, gegenüber Spec und Plan:

- Scheibe 3 und 4 teilen sich eine Migration (`0027`) und einen Commit, damit die Bots zwischen den
  Scheiben nicht ohne Expansionspfad bleiben.
- Die Fracht liegt als `jsonb` an `world_missions`. Die Reservierung ist `target_slot_id` mit
  partiellem Unique-Index, keine Spalte am Platz.
- Die Drohne ist kein Raumschiff, sondern ein Missionsfahrzeug (`missionCraft`, Rolle `drone`).
  Drohne und Settler nutzen vorhandene Bilder (`probe.webp`, `nomad.webp`).
- Die Regel „eine Station pro Account und Sektor“ bleibt bestehen; die Spec nennt sie nicht.
- Die Bot-Miner-Reserve für die Expansion und das Umleiten von Missionen bei Stationsverlust
  entfallen, weil Kolonien keinen Miner mehr brauchen und Missionen weiterfliegen.
- Die Balance-Prüfung der Startwelt erlaubt bis zu 25 Tage Referenzvorrat (vorher enger).
- Die Startplatzwahl ist eine SVG-Minikarte, nicht die Pixi-Karte. `GET /world/spawn-slots` öffnet
  einen Sektor, wenn kein Platz frei ist (Lesen mit Schreibwirkung). Der Admin-Seed legt Bots an.
- Karte: Das Kolonie-Modal hat keine Schiffswahl, weil es nur den Settler gibt. Der Angriffsmarker
  (Backlog-Punkt 1) ist nicht umgesetzt. `/world/frontier` liefert weiter Ziele, der Frontier-Tab
  nutzt nur die Limits. `getKnownSectors` bleibt für die Bots.
- Der Smoke-E2E-Test ist nicht erweitert: Klickziele auf dem Canvas hängen von der Weltlage ab. Die
  Modale wurden im Browser geprüft.
- Red → Green lief nicht durchgehend test-first; einige Tests entstanden mit dem Code.

## Risiken

- Scheibe 1 bricht viele Fixtures in `test/helpers/fixtures.ts`, die Rollen oder Slot-Typen setzen.
  Diese gleich im selben Zyklus anpassen.
- Wenn Plätze mit Raum für die Startertasche bei 5 Feldern nicht zuverlässig passen, entscheidet
  der Test in 1.3. Dann zuerst Plätze setzen und Felder ausweichen lassen, nicht die Feldzahl senken.
- Die Bots verlieren in Scheibe 3 und 4 ihren Expansionspfad, bis 3.4 und 4.7 fertig sind. Innerhalb
  der Scheibe nicht committen, bevor der Bot-Test wieder grün ist.
