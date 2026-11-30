# Umsetzungsplan: API-Vertrag und OpenAPI-Doku

Backlog-Punkt 3. Das Ziel sind **Antwort-Schemas für alle Routen**. Die OpenAPI-Doku entsteht
daraus als Nebenprodukt. Der Vertrag soll für Server, Frontend und Doku an einer Stelle stehen.

## Leitlinie: Das Backend ist führend

Der Vertrag beschreibt, was das Backend **heute tatsächlich liefert**, nicht was ein Typ behauptet
oder das Frontend erwartet.

- Typlügen werden so korrigiert, dass der Typ zur Antwort passt. Ein Typ, der etwas anderes
  behauptet als die Leitung liefert, wird angepasst, nicht die Antwort.
- Von Hand nachgebaute Typen im Frontend werden durch die Typen aus dem Vertrag ersetzt. Erwartet
  das Frontend ein Feld, das nicht geliefert wird, wird das Frontend angepasst.
- Ausnahme: Eine Antwort ist eindeutig falsch, zum Beispiel ein uneinheitliches Fehlerformat oder
  ein privates Feld, das nicht hinausgehen darf. Dann wird das Backend in derselben Scheibe
  korrigiert, und der Plan nennt es ausdrücklich.

## Ziel

- Jede Route deklariert ihre Antwort pro Statuscode mit einem Zod-Schema. Der Server gibt nur
  Felder aus, die im Schema stehen. Passt eine Antwort nicht zum Schema, ist das ein Fehler und
  kein stiller Drift.
- Die Antworttypen, die API-Services und Frontend verwenden, sind aus genau diesen Schemas
  abgeleitet.
- `GET /api/docs` zeigt eine lesbare OpenAPI-3.1-Doku aller Routen mit Auth, Parametern, Bodies,
  Antworten, Fehlern und wiederverwendbaren Komponenten.

## Bestandsaufnahme (Stand 2026-11-30, geprüft)

### Werkzeuge und Serializer

- `fastify-type-provider-zod` 7.0.0 und Zod 4.6.7 sind installiert. `validatorCompiler` und
  `serializerCompiler` sind in `app.ts` gesetzt. `jsonSchemaTransform` und
  `jsonSchemaTransformObject` für `@fastify/swagger` liefert die Bibliothek mit.
- Der Serializer ruft `safeEncode(schema, data)` auf. Lokal geprüft:
  - Überzählige Felder werden entfernt.
  - Ein falscher Typ wirft `ResponseSerializationError`. Der Error-Handler macht daraus eine 500
    und loggt sie.
  - `Date` wird zu einem ISO-String kodiert.

### Routen

43 Routen. Alle prüfen Parameter, Query und Body mit Zod, keine hat ein Antwort-Schema.

| Bereich     | Anzahl | Routen                                                                                                                                                                                    |
| ----------- | -----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth`      |      3 | `GET me`, `POST login`, `POST register` (201)                                                                                                                                             |
| `world`     |      6 | `GET chunks`, `trips`, `sectors`, `spawn-slots`, `frontier`, `ranking`                                                                                                                    |
| `stations`  |     17 | Liste, Gründung (201), Gebäude, Verteidigung, Raumschiffe, Abbau-Zuweisungen, Upgrades (200), Bauaufträge (202), Abbrüche (204), Angriff (201), Prognose, Expedition (201), Kolonie (201) |
| `asteroids` |      4 | Detail, Abbau-Vorschau, Zuweisung (201), Rückruf (202)                                                                                                                                    |
| `me`        |     10 | Ressourcen, Reisen, Logbuch, Kampfberichte (Liste und Detail), Weltmissionen, Forschung (Stand, Start mit 202, Abbruch mit 204, Warteschlangen-Abbruch mit 204)                           |
| `admin`     |      2 | `GET wrecks`, `POST sectors`                                                                                                                                                              |
| `health`    |      1 | 200 oder 503                                                                                                                                                                              |

### Typen auf der Leitung

Die gesamte Integrationssuite (179 Tests, alle grün) lief mit einem temporären Hook, der jedes
`Date` in Antworten meldete. Ergebnis:

- **Typlüge 1, die einzige mit Zeitpunkten:** `AuthenticatedUser.createdAt` und `updatedAt` gehen
  als `Date` aus `toAuthenticatedUser` hinaus. Auf der Leitung sind sie ISO-Strings, das Frontend
  bekommt sie aber als `Date` typisiert. Betroffen sind `GET /auth/me`, `POST /auth/login` und
  `POST /auth/register`.
- Alle anderen getroffenen Routen liefern Zeitpunkte schon als Strings. Für die 20 ungetesteten
  Routen klärt das erst die Abdeckung in Scheibe 1.

Die Drizzle-Spalten liefern alle `Date` (keine `mode: 'string'`). Jede neue Abbildung in einem
Service muss deshalb umwandeln, das Schema erzwingt es ab jetzt.

### Antworttypen außerhalb von `shared`

Die meisten Services geben `shared`-Typen zurück (`Station`, `Ranking`, `FrontierResponse`,
`SectorMapResponse`, …). Zwei Antworttypen liegen nur im API-Paket:

- `StationMiningAssignment` in `services/mining/assignment.ts`
- `AdminWreck` in `services/map/admin-wrecks.ts`

Einige Routen bauen ihr Antwortobjekt ohne eigenen Typ, etwa `{ stationId, buildings, buildSlots
}`, `{ stationId, upgrades }`, `{ resources, rates, storageCapacity }` und `{ asteroids, stations }`.

### Von Hand nachgebaute Typen im Frontend

Diese Typen doppeln den Vertrag und weichen teilweise ab:

| Frontend                                                                      | Backend liefert                                                                |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `MiningAssignment` (`station/store.ts`): vier Felder                          | `StationMiningAssignment`: deutlich mehr, darunter `id`, Raumschiff, Restmenge |
| `WorldChunk` (`map/world/ChunkStreamer.ts`)                                   | `{ asteroids, stations }` ohne Typ                                             |
| `AdminWreck` (`map/AdminMenu.vue`)                                            | `AdminWreck` im API-Paket                                                      |
| `{ upgrades }` inline (`combat/DefenseTab.vue`)                               | `{ stationId, upgrades }`                                                      |
| `{ buildings; buildSlots }` und `{ assignments }` inline (`station/store.ts`) | `{ stationId, buildings, buildSlots }` und `{ assignments }`                   |
| `errorBodySchema` (`shared/api/api-client.ts`) akzeptiert zwei Fehlerformen   | zwei Formen, siehe unten                                                       |

`StationDetail` im Store ist kein Antworttyp, sondern Zustand aus mehreren Antworten. Er bleibt,
seine Felder kommen aber aus dem Vertrag.

### Uneinheitliche Fehlerantworten

Der Error-Handler sendet `{ error: { code, message, details? } }`. Drei Routen senden stattdessen
selbst `{ message }`:

- `GET /asteroids/:id` (404)
- `GET /asteroids/:id/mining-preview` (400 und 404, aus `services/mining/preview.ts`)
- `DELETE /asteroids/:id/assignments/:assignmentId` (404)

Hier ist das Backend falsch und wird angepasst: Diese Routen werfen `AppError`. Das Frontend liest
`message` heute aus beiden Formen, kein Aufrufer verliert dadurch eine Meldung.

### Testabdeckung über HTTP

Die Suite ruft 23 der 43 Routen über HTTP auf. Ohne HTTP-Test sind:

- `GET /health`
- `GET /stations`
- `GET /stations/:id/buildings`, `defense`, `mining-assignments`, `spacecrafts`
- `POST /stations/:id/spacecrafts` (Bauauftrag), `POST …/defense/:key/upgrade`
- `DELETE …/buildings/:key/upgrade`, `DELETE …/defense/:key/upgrade`
- `POST /stations/:id/expeditions`, `POST /stations/:id/colonies`
- `DELETE /asteroids/:id/assignments/:assignmentId`
- `GET /me/research`, `POST /me/research/:key`, `DELETE /me/research/:key`
- `GET /me/combats/:id`, `GET /me/world-missions`
- `GET /world/frontier`, `GET /world/trips`

Behavior-Tests prüfen deren Services direkt. Ein Schemafehler würde dort aber erst in Produktion
als 500 auffallen. Diese Lücke schließt Scheibe 1, bevor das erste Schema strikt wird.

### Sonstiges

- **Sichtbarkeitsdaten:** Scannerabhängige Felder tragen `VisibleAsteroid.scanned`,
  `VisibleStation.integrity` und `RadarContact.signature`. Die Union `VisibleWorldMovement` aus
  `own_trip` und `radar_contact` unterscheidet sich über `kind`.
- **CSP:** `helmet` setzt `default-src 'none'` für die ganze API. Die Swagger-Oberfläche würde
  damit nicht laden.
- **Falscher Kommentar:** `api-client.ts` sagt „die Route prüft ihr Schema serverseitig“. Für
  Antworten stimmt das heute nicht.

## Entscheidungen

### Ort und Form der Schemas

1. **Eine Quelle:** Antwort-Schemas liegen in `packages/shared`, im Fachbereich der heutigen Datei
   (`station.ts`, `world.ts`, …). Aus jedem Interface wird ein Schema, der Typ wird unter demselben
   Namen abgeleitet:

   ```ts
   export const StationSchema = z.object({ … }).meta({ id: 'Station' });
   export type Station = z.infer<typeof StationSchema>;
   ```

   Die Imports in Frontend und API bleiben damit unverändert. `shared` hängt schon von Zod ab.

2. **Namen:** `<Typ>Schema` für das Schema und `<Typ>` für den Typ. Für Antworthüllen ohne eigenen
   Fachtyp gilt `<Route>Response`, zum Beispiel `StationBuildingsResponse` und
   `WorldChunkResponse`.
3. **Komponenten:** Wiederverwendete Schemas bekommen `.meta({ id })`. Mit
   `jsonSchemaTransformObject` erscheinen sie in der Spec als `components/schemas` mit `$ref`,
   statt in jeder Route ausgeschrieben zu werden. Hüllen, die nur einmal vorkommen, bleiben inline.
4. **Die zwei API-eigenen Antworttypen ziehen nach `shared` um:** `StationMiningAssignment` und
   `AdminWreck`. Der Service importiert den Typ dann von dort.
5. **Services geben den Vertragstyp zurück:** Jede Service-Funktion, deren Ergebnis eine Route
   ausliefert, deklariert den `shared`-Typ als Rückgabetyp. TypeScript fängt dann fehlende oder
   falsch typisierte Felder schon beim Typecheck und nicht erst als 500 zur Laufzeit.

### Inhalt der Schemas

6. **Format auf der Leitung, nicht das Domänenobjekt:** Zeitpunkte sind `z.iso.datetime()`, also
   Strings. Es gibt keine Codecs und nicht zwei Typen je Schema. Für Typlüge 1 heißt das:
   `toAuthenticatedUser` liefert ISO-Strings, und `AuthenticatedUser` wird aus dem Schema
   abgeleitet. Die drei Aufrufer im API-Paket, falls einer `Date` braucht, werden im Typecheck
   sichtbar und angepasst.
7. **Felder wie heute:** Für jedes Feld gilt die heutige Form. Ein Feld, das immer da ist, aber
   leer sein kann, ist `.nullable()`. `.optional()` gilt nur, wo der Schlüssel heute wirklich fehlt,
   etwa `OwnWorldTrip.miningStartedAt`. Ohne Not wird nichts umgebaut.
8. **Strikte Ausgabe, kein Durchreichen:** kein `z.any()`, `z.unknown()`, `.passthrough()` oder
   `z.looseObject()` in Antworten. Für Maps über Ressourcen und Schlüssel gilt `z.record(enum,
…)` oder `z.partialRecord`, nicht `z.record(z.string(), z.any())`.
9. **Unions immer mit Diskriminator:** `VisibleWorldMovement` und jede weitere Variante nutzen
   `z.discriminatedUnion('kind', …)`. Eine einfache `z.union` nimmt beim Kodieren den ersten
   passenden Zweig. Mit dem Entfernen überzähliger Felder kann sie so Felder einer anderen Variante
   verschlucken oder ausliefern. Das ist sicherheitsrelevant, denn es geht um Scanner-Daten.
10. **Feldbeschreibungen:** Die heutigen JSDoc-Kommentare an Interface-Feldern werden zu
    `.describe()`. Damit landen sie in der Spec, und es gibt keinen Kommentar mehr neben dem
    Schema.

### Statuscodes und Fehler

11. **Je Statuscode ein Schema:**
    - 200 und 201 bekommen das Antwort-Schema.
    - 202 und 204 bekommen `z.null()` mit Beschreibung. Ob die Bibliothek das für leere
      Antworten sauber ausgibt, prüft Scheibe 0. Ist das nicht der Fall, gilt die dort gefundene
      Form für alle.
    - `/health` bekommt für 200 und 503 dasselbe Schema.
12. **Ein Fehlerformat:** Ein `ErrorResponseSchema` in `shared` (`{ error: { code, message,
details? } }`, `code` als Enum aus `ErrorCode`) wird über eine Konstante aus `lib/route.ts` für
    `4XX` und `5XX` an jede Route gehängt. Die drei Routen mit `{ message }` werfen stattdessen
    `AppError`. Das Frontend ersetzt sein `errorBodySchema` durch `ErrorResponseSchema`.

### Netz und Grenzen

13. **Das Schema ist ein zweites Netz, kein Ersatz.** Die Sichtbarkeitsregeln bleiben in den
    Services (`AGENTS.md`). Das Schema verhindert nur, dass ein versehentlich mitgegebenes Feld
    ausgeliefert wird. Unschärfen wie gerundete Integrity oder `null` außerhalb der Abdeckung
    bleiben Service-Logik und behalten ihre Tests.
14. **Drift in Tests sichtbar machen:** Das Entfernen überzähliger Felder ist in Produktion das
    Netz, in Tests würde es Drift verstecken. `buildTestApp` setzt deshalb
    `strictSerializerCompiler`: Er serialisiert wie Produktion und schlägt fehl, wenn dabei ein
    Feld weggefallen ist. Produktion entfernt die Felder weiter still. Liefert ein Service ein Feld,
    das nicht im Vertrag steht, entscheidet die jeweilige Scheibe: ins Schema aufnehmen, wenn das
    Frontend es nutzt, sonst im Service weglassen.
15. **Vollständigkeitsprüfung:** Ein Test baut die App, sammelt alle Routen über `onRoute` und
    schlägt fehl, wenn eine Route unter `/api` kein `schema.response` hat oder `response` keinen
    Erfolgsstatus beschreibt. Er führt eine Ausnahmeliste, die nur schrumpfen darf. In der letzten
    Routen-Scheibe wird sie gelöscht.
16. **Leistung:** `safeEncode` läuft bei jeder Antwort. Kritisch sind `/world/chunks` (große Listen)
    und `/world/trips` (wird oft abgefragt). Gemessen wird vorher und nachher mit dem Seed eines
    Playtests: der Median der Serialisierungszeit aus 50 Aufrufen. Kostet es mehr als 10 % der
    Antwortzeit, bekommt die Route einen `known-limit:`-Kommentar und eine gezielte Lösung, etwa
    ein flacheres Schema für die Liste. Sie bleibt nicht ohne Schema.

### OpenAPI

17. **Registrierung:** `@fastify/swagger` mit `openapi: '3.1.0'`, `transform: jsonSchemaTransform`
    und `transformObject: jsonSchemaTransformObject`, registriert vor `autoload`.
    `@fastify/swagger-ui` liefert die Spec unter `/api/docs/json` und die Oberfläche unter
    `/api/docs`.
18. **Automatische Metadaten** in einem `onRoute`-Hook, damit keine Route sie von Hand pflegt:
    - `security: [{ bearerAuth: [] }]`, wenn `onRequest` `authenticate` enthält.
    - `tags` aus dem ersten Pfadsegment (auth, me, stations, asteroids, world, admin, health).
    - `operationId` aus Methode und Pfad, zum Beispiel `getStationBuildings` und
      `postStationAttack`. Die IDs sind stabil und eindeutig, der Doku-Test prüft das.
19. **Texte:** `summary` (eine Zeile) und `description` stehen im Schema-Objekt der Route. Sie
    werden aus den heutigen JSDoc-Kommentaren übernommen, und der JSDoc entfällt. Es gibt nur eine
    Stelle.
20. **CSP:** Nur die Antworten unter `/api/docs` bekommen eine gelockerte CSP (`script-src 'self'`,
    `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`), überall sonst bleibt
    `default-src 'none'`.
21. **Erreichbarkeit:** Die Doku ist auch in Produktion erreichbar. Sie ist für die Bewerbung
    gedacht und enthält keine Geheimnisse. Admin-Routen erscheinen unter dem Tag `admin`, ihre
    Prüfung bleibt serverseitig. `/api/docs` ist von der Rate-Limit-Ausnahme nicht betroffen, das
    Rate-Limit ist pro Route opt-in.

## Nicht-Ziele

- Kein generierter API-Client und keine Codegen-Pipeline. Das Frontend nutzt weiter
  `apiClient.get<T>()`, nur `T` stammt jetzt sicher aus dem Vertrag.
- Keine Laufzeitprüfung der Antworten im Frontend. Der Server garantiert den Vertrag.
- Keine Versionierung (`/v1`) und kein Abgleich mit älteren Versionen. Es gibt genau ein Frontend,
  das mit der API ausgeliefert wird.
- Keine eingecheckte `openapi.json` und keine Erkennung von Breaking Changes in CI. Das lohnt sich
  erst bei externen Clients.
- Realtime-Nachrichten (`shared/src/realtime.ts`) gehören nicht zu OpenAPI. Dieselbe
  Zod-Umstellung kann später folgen, wenn Bedarf da ist.
- Keine `examples` in der Spec, solange niemand sie vermisst.

## Scheiben

Jede Scheibe ist für sich mergebar. Nach jeder Scheibe sind `npm run check` und die betroffenen
Integrationstests grün.

### Scheibe 0: Spike an den Auth-Routen (erledigt)

Umgesetzt:

- `AuthenticatedUserSchema` und `AuthResponseSchema` in `shared/auth.ts`, dazu `UserRoleSchema`
  und `UserStatusSchema`. `toAuthenticatedUser` liefert ISO-Strings, damit ist Typlüge 1 behoben.
  Die einzige Stelle, die `Date` erwartete, war eine Fixture in `frontend/test/unit/auth-store.test.ts`.
- `ErrorResponseSchema` in `shared/index.ts` und `errorResponses` in `lib/route.ts`. Im Kopf von
  `lib/route.ts` steht das Muster.
- Antwort-Schemas für `GET /auth/me`, `POST /auth/login` und `POST /auth/register` (201).
- `lib/response-serializer.ts` mit `strictSerializerCompiler`. `buildApp({ strictResponses })`
  setzt ihn, `buildTestApp` schaltet ihn ein.
- Tests:
  - `auth.api.test.ts`: genau die Felder des Vertrags, `createdAt` als ISO-String, die Felder der
    Validierungsfehler.
  - `unit/response-serializer.test.ts`: die strikte Prüfung selbst.

Geklärt:

- **202 und 204:** `z.null()` funktioniert. Die Route sendet `reply.status(…).send(null)`, weil der
  typisierte Provider ein Argument verlangt. Bei 204 bleibt der Body leer, bei 202 steht dort
  `null`. Das Frontend behandelt beides gleich (Entscheidung 11 gilt).
- **Strikter Serializer:** Er braucht keine Schema-Kopien. Er serialisiert wie Produktion und
  vergleicht danach Eingabe und Ausgabe. Jedes Feld, das die Kodierung weggelassen hat, lässt den
  Test scheitern (Entscheidung 14 gilt).
- **`.meta({ id })`:** Die Route verweist mit `$ref` auf `#/components/schemas/<id>`, und die
  Ausgabeschemas tragen `additionalProperties: false`. Weil auch Eingabeschemas registriert
  werden, erscheint zusätzlich eine `…Input`-Variante. Ob die in der Doku stört, entscheidet
  Scheibe 1.
- **Neu: Ein `Date` in einem Datumsfeld des Schemas ist eine 500.** Eine vergessene Umwandlung
  fällt also sofort auf und wird nicht still zum falschen Typ.
- **Neu: Fehlerantworten werden ebenfalls geprüft.** Passt eine Fehlerantwort nicht, sendet Fastify
  `FST_ERR_FAILED_ERROR_SERIALIZATION` (500) statt des eigentlichen Fehlers. Der erste Versuch mit
  `details: z.json()` scheiterte genau so an Validierungsfehlern, weil `error.validation` in
  `params` Zod-Interna mitträgt. Deshalb ist `details` jetzt eine typisierte Union: eine Liste von
  Validierungsfehlern oder `{ reason }`. Der Error-Handler sendet von Validierungsfehlern nur
  `keyword`, `instancePath`, `schemaPath` und `message`, `params` fällt weg. Das ist eine bewusste
  Korrektur am Backend: Kein Client hat `params` gelesen, das Frontend nutzt nur `message`.

### Scheibe 1 (erledigt): Infrastruktur, Doku und Abdeckung

- Abhängigkeiten `@fastify/swagger` und `@fastify/swagger-ui` installieren und in `app.ts`
  registrieren.
- Den `onRoute`-Hook für Security, Tags und `operationId` einrichten, die CSP unter `/api/docs`
  lockern.
- Test `api-docs.api.test.ts`:
  - `/api/docs/json` ist gültiges OpenAPI 3.1 und enthält alle registrierten Pfade.
  - Die `operationId`s sind eindeutig.
  - Geschützte Routen tragen `security`.
  - `/api/docs` antwortet mit HTML.
- Den Vollständigkeitstest (Entscheidung 15) mit der Ausnahmeliste der übrigen 40 Routen anlegen.
- `contract.api.test.ts` anlegen: Ein geseedeter Spieler mit Station ruft jede der 20 bisher
  ungetesteten Routen einmal über HTTP auf, und der Test prüft den Erfolgsstatus. Er enthält
  keine Fachprüfungen, die stehen in den Behavior-Tests. Ab hier fällt jeder Schemafehler in CI
  auf statt in Produktion.

Ergebnis: Der Test heißt `test/unit/api-docs.test.ts` und baut die App ohne Datenbank. Die
Ausnahmeliste des Vollständigkeitstests war nach Scheibe 4 leer und ist gelöscht. Der Test prüft
zusätzlich, dass jeder `$ref` auflöst, die Doku-Seite eine eigene CSP bekommt und die API
`default-src 'none'` behält.

### Scheibe 2 (erledigt): Welt und Sichtbarkeit (höchstes Risiko zuerst)

- Schemas für `VisibleAsteroid`, `VisibleStation`, `StationVisualProfile`, `OwnWorldTrip` und
  `RadarContact` (diskriminiert als `VisibleWorldMovement`), außerdem `SlotView`,
  `SlotMapResponse`, `Ranking`, `RankingEntry`, `InfluenceBreakdown`, `SectorMapResponse`,
  `FrontierResponse` und `WorldChunkResponse`.
- Routen: `world/chunks`, `world/trips`, `world/sectors`, `world/spawn-slots`, `world/frontier` und
  `world/ranking`.
- Neue Fälle in `scanner-visibility.behavior.test.ts` oder einem API-Test:
  - Ein Radar-Kontakt außerhalb der Abdeckung liefert über HTTP genau die Felder von
    `radar_contact`.
  - Eine fremde, ungescannte Station liefert `integrity: null`.
- Leistung von `/world/chunks` und `/world/trips` messen (Entscheidung 16) und das Ergebnis hier
  eintragen.

Ergebnis Leistung (Entscheidung 16), gemessen mit dem Serializer allein:

| Antwort                                                     | `JSON.stringify` | mit Schema |
| ----------------------------------------------------------- | ---------------- | ---------- |
| `/world/chunks`, 3000 Asteroiden und 100 Stationen (608 kB) | 0,42 ms          | 0,79 ms    |
| `/world/trips`, 300 Bewegungen                              | 0,09 ms          | 0,19 ms    |

Die rund 0,4 ms Aufschlag bleiben weit unter 10 % der Antwortzeit. Ein `known-limit:` ist nicht
nötig.

### Scheibe 3 (erledigt): Stationen

- Schemas für Station, Gebäude mit Effekten und Bauplätzen, Verteidigung, Raumschiffe und Werft,
  Bauaufträge, Abbau-Zuweisungen (`StationMiningAssignment` zieht um), Kampfbericht,
  Angriffsprognose und Weltmission.
- Routen: alle 17 unter `stations/`, mit 201, 202 und 204 wie heute.
- Bestehende Tests: `player-economy.api.test.ts`, `queue.api.test.ts`, `combat.api.test.ts` und
  `contract.api.test.ts`.

Ergebnis: Der Vertragstest fand eine echte Abweichung. `GET /stations/:id/defense` gab das interne
Seed-Feld `startingLevel` jeder Definition mit aus. Der Service entfernt es jetzt. Eine Prüfung
aller Definitionen aus `game-config` fand keine weitere. Raumschiff-Definitionen tragen `costs` und
`requirements` absichtlich, das erweiterte Schema bildet sie ab.

### Scheibe 4 (erledigt): Asteroiden, eigener Spieler, Admin, Health

- Schemas für `AsteroidDetail`, `MiningPreview`, Ressourcen-Übersicht, eigene Reisen
  (`UserTrip`), Logbuch, Forschungsstand, Kampfberichte, Weltmissionen, Admin-Wracks (`AdminWreck`
  zieht um), Sektor-Freischaltung und Health.
- Die drei Routen mit `{ message }` auf `AppError` umstellen, `services/mining/preview.ts` gibt
  dafür einen `ErrorCode` statt eines Statuscodes zurück.
- Routen: `asteroids/` (4), `me/` (10), `admin/` (2) und `health`.
- Die Ausnahmeliste des Vollständigkeitstests ist danach leer und wird gelöscht.

Ergebnis: `services/mining/preview.ts` wirft `AppError` (`NOT_FOUND`, `INVALID_INPUT`) und gibt
`MiningPreview` zurück. `get-asteroid` und `delete-assignment` werfen ebenfalls `AppError`. Health
kennt nur noch `ok` und `degraded`, die Datenbank `ok` und `error`. Den Wert `unknown` konnte die
Route nie liefern, er ist entfernt. Danach liefen alle 183 Integrationstests mit dem strikten
Serializer grün.

### Scheibe 5 (erledigt): Frontend dem Backend angleichen

- Nachgebaute Typen durch Importe aus `shared` ersetzen:
  - `MiningAssignment` durch `StationMiningAssignment`
  - `WorldChunk` durch `WorldChunkResponse`
  - `AdminWreck` durch den Typ aus `shared`
  - die inline-Hüllen in `station/store.ts` und `combat/DefenseTab.vue` durch die
    `…Response`-Typen
- `StationDetail` setzt sich aus den Vertragstypen zusammen.
- `errorBodySchema` in `api-client.ts` durch `ErrorResponseSchema` ersetzen und den Kommentar zur
  Typzusicherung so formulieren, dass er jetzt stimmt.
- Jede Stelle, die `npm run typecheck` danach meldet, ist eine echte Abweichung. Sie wird im
  Frontend behoben, so wie das Backend liefert.
- Prüfung im Browser: Karte, Stationspanel, Verteidigung, Forschung, Logbuch und Admin-Menü laden
  ohne Konsolenfehler.

Ergebnis: vue-tsc meldete nach dem Tausch keine Abweichung. Zusätzlich ersetzt
`AssignMinersForm.vue` seinen nachgebauten `MiningPreview` durch den aus `shared`. Das Admin-Menü
behält die inline-Hülle `{ wrecks: AdminWreck[] }`, die genau dem Routenschema entspricht. Im
Browser luden Karte, Stationspanel mit allen Reitern, Forschung, Logbuch, Ranking und die
Abbau-Vorschau ohne Konsolenfehler, und alle API-Aufrufe antworteten mit 200. Das Admin-Menü war
nicht prüfbar, weil das Testkonto keine Admin-Rolle hat.

### Scheibe 6 (erledigt): Lesbarkeit der Doku

- Jede Route hat `summary` und, wo nötig, `description`, übernommen aus dem JSDoc (Entscheidung 19).
- Jedes Feld mit nicht offensichtlicher Bedeutung hat `.describe()` (Entscheidung 10). Mindestens:
  `scanned`, `integrity`, `remainingFraction`, `signature`, `velocityX/Y` und `groupSize`.
- Die Spec ist einmal mit der Swagger-Oberfläche durchgeklickt: Jede Gruppe öffnet, `$ref`s lösen
  auf, und „Authorize“ mit einem Token funktioniert.
- Kurzer Abschnitt in `README.md` mit dem Link auf `/api/docs` und den zwei Sätzen zum
  Vertragsprinzip.
- `npm run verify` läuft durch.

Ergebnis: Alle 43 Routen haben `summary`, die meisten auch `description`. Die JSDoc-Kommentare der
Routen sind entfernt, und `api-docs.test.ts` prüft, dass keine Route ohne `summary` bleibt.
`.describe()` ist ergänzt für `groupSize` und die eigene `integrity`. Die Swagger-Oberfläche zeigt
alle Gruppen, die Union von `/world/trips` mit beiden Varianten und 52 Komponenten. Der
„Authorize“-Dialog öffnet mit `bearerAuth`. Ein Aufruf mit Token wurde dort nicht durchgespielt,
den Token-Transport decken die Integrationstests ab. `npm run verify` läuft durch: 178 API-Unit-, 19 Frontend-Unit- und
183 Integrationstests sowie der Playtest-E2E. Dabei fiel eine Frontend-Fixture ohne `code` in der
Fehlerantwort auf. Sie ist an den Vertrag angepasst.

## Risiken

- **500 statt Drift:** Eine Antwort, die nicht zum Schema passt, ist ab jetzt ein Serverfehler.
  Abgefangen wird das durch den Typecheck der Service-Rückgabetypen (Entscheidung 5), den strikten
  Test-Serializer (Entscheidung 14) und den HTTP-Aufruf jeder Route (Scheibe 1).
- **Felder verschwinden still in Produktion:** Fehlt einem Schema ein Feld, entfernt Produktion es
  ohne Fehler. Der strikte Test-Serializer macht das in CI sichtbar. Entfällt er nach Scheibe 0,
  bleibt nur die Regel, jedes Schema aus dem bestehenden Interface abzuleiten und nicht aus dem
  Gedächtnis.
- **Leistung** bei großen Listen, siehe Entscheidung 16.
- **Bundlegröße:** Das Frontend importiert die Typen mit `import type`, das kostet nichts. Nur
  Laufzeit-Importe wie `ErrorResponseSchema` zählen, und Zod ist im Frontend schon enthalten.
- **Bauvorgang:** `shared` wird vor API und Frontend gebaut (`build:packages`). Neue Zod-Exporte
  ändern daran nichts.
