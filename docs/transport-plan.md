# Umsetzungsplan: Ressourcen-Transporte zwischen eigenen Stationen

Status: Phase 1 und 2 umgesetzt am 2026-12-07, Phase 3 nur Plan (siehe
[Entscheidungen](#entscheidungen) und [Abweichungen](#abweichungen-vom-plan)).

## Ziel

Wer mehrere Stationen hat, schiebt Rohstoffe von einer zur anderen: Überschuss der Hauptstation in
eine junge Kolonie, seltene Eckressourcen dorthin, wo gebaut wird. Ein Transport ist eine weitere
Reise in `spacecraft_trips` mit gefülltem `cargoManifest`; Abfahrt, Ankunft und Abrechnung folgen
dem Muster von Unterstützung (`combat/support.ts`) und Umsiedlung (`combat/destruction.ts`).

## Entscheidungen

1. **Nur eigene Stationen.** Keine Verbündeten, kein Allianz-Transport.
2. **Nicht abfangbar.** Transporte sind keine Kampfziele (`known-limit:` am Handler).
3. **Kostenlos wie alle Flüge.** Nur optionaler Warp kostet Hydrogenium, wie überall.
4. **Ein Schiffstyp pro Transport.** Eine Reise hat genau eine `stationSpacecraftId`; gemischte
   Frachtflotten bräuchten eine eigene Tabelle wie `station_garrisons`. Wer Courier und Hauler
   schicken will, startet zwei Transporte.
5. **Handel zwischen Spielern (Phase 3) bleibt Plan.** Er braucht einen Markt mit Treuhand und wird
   erst nach Phase 1 und 2 angegangen.

## Phasen

| Phase | Inhalt                                                           | Status    |
| ----- | ---------------------------------------------------------------- | --------- |
| 1     | Einmaliger Transport zwischen zwei eigenen Stationen             | umgesetzt |
| 2     | Handelsrouten: wiederkehrende Transporte, eigene Stationen       | umgesetzt |
| 3     | Markt zwischen Spielern: Angebot gegen Gegenangebot mit Treuhand | nur Plan  |

## Abweichungen vom Plan

- **Routen-Tabelle liegt in `fleet`**, nicht in `transport`: Die Stationsvernichtung (`combat`,
  Schicht 5) beendet die Routen der zerstörten Station und darf `transport` (Schicht 6) nicht
  importieren. `spacecraft_trips.route_id` zeigt auf die Route (`ON DELETE SET NULL`).
- **Keine Warte-Zustände bei Routen.** Ist zu Hause nichts über der Reserve, fliegt der Frachter die
  Runde leer und lädt beim nächsten Start, was inzwischen da ist. Das braucht keinen eigenen Takt
  und bleibt deterministisch.
- **Kein `recallRequestedAmount`.** Eine Route endet sofort; ihre Frachter beenden die laufende
  Runde und bleiben dann zu Hause.
- **Routen fliegen ohne Warp** (wie Bot-Flüge); nur der einmalige Transport kann warpen.
- **Ein Logbuch-Eintrag** (`transport_delivered`, mit dem zurückfliegenden Rest), kein eigener
  `transport_returned`.
- **Abschnitt „Transport" im Logistik-Tab**, sichtbar ab Colony Logistics: Routen mit „End route",
  Transporte unterwegs (ein- und ausgehend) mit Fortschritt; „Send cargo" öffnet ein Modal (einmalig
  oder als Route), das nur sichtbare Rohstoffe anbietet.
- **Bots** (`bot/goals/logistics.ts`, aufgerufen aus `checkUrgentMaintenance`): ab zwei Stationen
  ein Courier, dann Überschuss (über 70 % Lager) an eine Station unter 30 %, bis beide bei der Hälfte
  sind. Kein eigenes Ziel nötig.

## Phase 1

### Schiffe (`packages/game-config/src/spacecrafts.ts`)

Neue Rolle `transport` in `SpacecraftRoleSchema` (`packages/shared/src/station-spacecraft.ts`).
Nicht `freighter`: Das Wort steht für Wrack-Klassen (`FreighterClass`, `wreck-gen.ts`).

Transporte lohnen sich erst ab der zweiten Station, also ab `colony_logistics` 1 und Werft 4 (wie
der Settler). Werte eingeordnet zwischen Minern (Mole 100, Titan 400 Fracht) und Settler (2000):

| Schiff  | Fracht | Tempo | Crew | Bauzeit | Voraussetzung                                        | Kosten (C / Ti / H / Kyber) |
| ------- | ------ | ----- | ---- | ------- | ---------------------------------------------------- | --------------------------- |
| Courier | 500    | 100   | 2    | 120     | `colony_logistics` 1, Werft 4                        | 200 / 150 / 80 / –          |
| Hauler  | 2000   | 60    | 6    | 480     | `colony_logistics` 1, `cargo_compression` 2, Werft 7 | 900 / 800 / 400 / 80        |

Angriff 0, Verteidigung gering (5 / 15). Die Forschung `cargo_compression` erhöht die Ladung über
`modifiers.cargo` automatisch. Ein Lager auf Stufe 1 fasst 5000 pro Ressource; ein Hauler füllt also
40 %. Werte sind Startpunkt für einen Balance-Durchlauf, nicht final.

### Schema und Migration

- `trip_purpose` bekommt `transport` und `transport_return`: `0042_transport_trips.sql` mit
  `ALTER TYPE trip_purpose ADD VALUE …` und `--> statement-breakpoint` dazwischen, genau wie
  `0035_station_garrisons.sql`. Geprüft: Der Drizzle-Migrator (`postgres-js/migrator`) führt das so
  schon zweimal aus. Die neuen Werte dürfen in derselben Migration nicht benutzt werden.
- `_journal.json` und `lib/db/schema/spacecraft-trips.ts` (Enum) anpassen; keine neue Tabelle.
- `0041` ist die laufende Bot-Arbeit; die Nummer passt sich an, falls sich das ändert.

### Spiellogik (`apps/api/src/services/transport/shipments.ts`)

`startTransport({ userId, stationId, targetStationId, spacecraftKey, amount, cargo, warp, context })`
in einer Transaktion, Sperr-Reihenfolge wie bei `startSupport`:

1. Ausgangsstation sperren: `findOwnedStationForUpdate` (station).
2. Ziel: `findActiveStation`, muss `userId` gehören und ≠ Ausgangsstation sein.
3. Schiffstyp muss Rolle `transport` haben; Schiffe reservieren (`reserveSpacecraft`, station).
4. Fracht ≤ `amount × cargo × modifiers.cargo` (`getStationResearchModifiers`), nur bekannte
   Ressourcen, Mengen > 0, ganzzahlig.
5. Fracht abbuchen: `payStationCosts` (atomar; reicht der Bestand nicht → `AppError`, alles zurück).
6. Optional Warp: `payRequestedWarp(tx, home.id, warpCost(distance, crew, 2))` (beide Wege, da die
   Rückkehr fest ist; wie Abbau).
7. `insertTrip` mit `purpose: 'transport'`, `cargoManifest: cargo`, Ankunft über
   `applyTravelSpeed`.

Ankunft, eingehängt in `transport/trip-arrivals.ts`:

- `handleTransportArrival`: Zielstation sperren (`findStationForUpdate`).
  - Ziel zerstört oder nicht mehr dem Besitzer → ganze Fracht fliegt zurück.
  - Sonst `creditStationResources` (begrenzt durchs Lager) und `updateTripCargo(tx, id, credited)`.
  - Immer eine `transport_return`-Reise zur Ausgangsstation; sie trägt den Rest, der nicht ins Lager
    passte (oder `null`). Nichts geht verloren.
- `handleTransportReturnArrival`: Rest gutschreiben (`creditStationResources`; was dann noch zu viel
  ist, verfällt: `known-limit:`), Schiffe freigeben (`releaseSpacecraftClamped`).
- Einmaligkeit regelt schon `claimTripArrival`.
- Ausgangsstation zerstört: `relocateTrips` (`destruction.ts`) bringt Schiffe samt Fracht schon zur
  nächsten Zuflucht; der Zweig in `tripGroups` fällt korrekt auf `{ key: groupSize }` zurück.

### API und Typen

- `POST /stations/:stationId/transports`, Vorlage
  `routes/stations/_stationId/support/post-support.ts`; Zod-Schema in `packages/shared`.
- `WorldTripPurposeSchema` (`packages/shared/src/world.ts`) um beide Werte ergänzen.
- `getActiveUserTrips` (`transport/trips.ts`) liefert Transporte samt `cargoManifest` schon mit,
  weil beide Stationen dem Spieler gehören. Keine neue Lese-Route nötig.

### Sichtbarkeit (`services/world/world.ts`)

- `projectTrip`: Fremde sehen im Scanner Schiffstyp und Anzahl, außerhalb nur einen Punkt (gilt
  schon für alle Reisen). Die Fracht geht nur an den Besitzer; `world.ts` gibt `cargoManifest` heute
  nicht an Fremde weiter. Beim Umsetzen mit einem Test absichern.

### Logbuch, Ereignisse, Playtest

- Logbuch: `transport_delivered` (geliefert, zurückgeschickt) und `transport_returned` (Rest
  zurück, ggf. verfallen).
- `completion-events.ts`: `transport_delivered` für Playtest-Statistik.
- `tools/playtest/invariant-queries.ts`: Reisen `transport` und `transport_return` als
  Sperr-Halter aufnehmen, wie `relocate` (`stationSpacecraftId`, `groupSize`). Sonst meldet die
  Invariante gesperrte Schiffe ohne Halter.

### Frontend

- `features/fleet` (Werft, Flotte): neue Schiffe erscheinen über die Config; der Rollen-Filter
  zeigt `transport` automatisch. Bilder für Courier und Hauler fehlen noch (Platzhalter nutzen).
- Neues Feature `features/transport` (in `apps/frontend/src/README.md` eintragen):
  `SendTransportModal.vue`: Zielstation aus `stationStore.state.stations` (ohne aktuelle),
  Schiffstyp und Anzahl (`ShipAmountRow`), Fracht je Ressource mit Ladungsbalken, `WarpOption`,
  Flugzeit wie in `LaunchFleetModal.vue`.
- Einstieg: Knopf „Send cargo" im `LogisticsTab` (`features/mining`) der Ausgangsstation; nur
  sichtbar ab zwei Stationen und mit bereitem Transportschiff.
- `LogisticsTab` → „Arriving": kennt heute nur Abbau-Rückflüge (`shared/mining-income.ts`).
  Ankommende Transporte aus den Reisen des Overview-Stores dazunehmen.
- `features/map/world/TripLayer.ts` → `PURPOSE_COLOR` (der Typ erzwingt neue Einträge) und
  `features/overview/store.ts` → Beschriftung („Cargo en route", „Freighter returning").

### Bots (`services/bot/goals/economy.ts`)

Bots mit mehreren Stationen schicken Überschuss (über 70 % Lager) an die Station, der für ihr
nächstes Ziel Rohstoffe fehlen. Gleicher `startTransport`, gleiche Regeln. Kleinster Schritt: erst
nach den Spieler-Tests, als eigenes Ziel mit einem Verhaltenstest.

### Tests (`apps/api/test/integration/transport.behavior.test.ts`)

- Zwei gleichzeitige Transporte über dem Bestand → genau einer gelingt, Bestand nie negativ.
- Ziel gehört einem anderen Spieler (auch Verbündetem) → abgelehnt.
- Volles Ziellager → Rest fliegt zurück, Summe aus Gutschrift und Rest = Fracht.
- Ziel zerstört während des Flugs → volle Fracht kehrt um.
- Ankunft wird zweimal abgerechnet → nur eine Gutschrift.
- Danach `npm run check`, der Test selbst, dann `npm run verify`.

## Phase 2: Handelsrouten

- Tabelle `transport_routes` (Modul `fleet`): Ausgangsstation, Zielstation, Ressource, Reserve
  (`keep_amount`), Schiffstyp, Anzahl.
- Bei `transport_return` startet der nächste Flug, solange die Route besteht; er lädt den Bestand
  über der Reserve, höchstens die Ladung der Frachter.
- `POST /stations/:stationId/transport-routes`, `GET /me/transport-routes`,
  `DELETE /transport-routes/:id`.
- Nur eigene Stationen, wie Phase 1.

## Phase 3: Markt zwischen Spielern (nur Plan)

- Tabelle `trade_offers`: Anbieter, Station, gibt A, will B, Ablauf.
- Treuhand: Beim Erstellen wird A abgebucht; wer annimmt, zahlt B sofort. Beide Waren reisen als
  Transport, sodass die Entfernung zählt.
- Offen: Schutz gegen Rohstoff-Schieberei über Zweitkonten (Kursgrenzen, Gebühr, Mindest-Kontoalter),
  Sichtbarkeit der Angebote (Scanner-Reichweite oder weltweit), ob Verbündete einen Rabatt bekommen.
