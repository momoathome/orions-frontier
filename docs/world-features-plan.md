# Umsetzungsplan: Sterne, Planeten und Wracks

Status: Plan für [Wracks und Planeten](./design-compass.md#wracks-und-planeten). Scheiben 1
(Weltbild) und 2 (Bergung auf dem Mining-Pfad) sind umgesetzt. Für Scheibe 1 fehlen nur noch die
Sternbild aus Scheibe 6; bis dahin zeichnet die Karte eine Platzhalterscheibe. Planeten sind nach
der zweiten Sichtprüfung vorerst entfernt: zu groß, und offen ist, ob sie zur Spielphilosophie
passen. Scheiben 3–5 (Frachter, Ruine, Altes Tor, Weltbericht) sind umgesetzt. Frachter und Ruine sind
Vektor-Platzhalter, das Tor ein im Canvas gezeichnetes Bild; der Innenring dreht sich, das Leuchten
pulsiert, das Warnlicht der Ruine blinkt. Jede Art hat drei Varianten, gewählt aus der Position des Wracks (`wreckVariant`, nur Optik und Trefferradius; gleicher Seed, gleiches Aussehen, auch nach einem Zurücksetzen der Welt): Frachter als Containerschiff, Tanker oder Massengutfrachter; Ruinen als Ringstation (Radius 200), Kreuz-Außenposten (150) oder Spindel-Habitat (260); Superstrukturen als Ancient Gate (460), Derelict Ark (520, Lauflicht am Rumpf) oder Dyson Fragment (480, taumelt langsam). Abweichungen: Die seltene Ressource einer Ruine wird
zufällig gewählt, nicht nach `rareResourceForSector`; das Tor liegt in 2 % der Sektoren. Messung
über zehn Seeds mit Radius 8 (289 Sektoren): ~2 Frachter pro Sektor, Klassen ~70/23/5 %, 17–36
Ruinen, 1–8 Tore; die nächste Ruine liegt im Ring 2–3, das nächste Tor im Ring 2–6. Admins finden Wracks über das Admin-Menü der Karte (`GET /admin/wrecks`, bis Ring 12 aus dem Seed); ein Klick schaltet außerhalb von Produktion den Sektor frei (`POST /admin/sectors`), schaltet den Scanner ab und öffnet das Wrack. Arbeitsweise, Testbefehle und Commit-Regeln wie im
[Sektor-Plan](./sector-expansion-plan.md#arbeitsweise-red--green--refactor): ein Red-Green-Refactor-
Zyklus pro Schritt, am Ende jeder Scheibe `npm run check`, die Tests der Scheibe und
`npm run verify`.

## Entscheidungen vor dem Start

Bestätigt am 2026-11-27. Diese drei Punkte bestimmen den Plan.

1. **Salvager sind die Rolle für Wracks und Trümmer, und Bergung funktioniert wie Mining.** Ein
   Wrack und ein Kampftrümmerfeld sind beides Asteroiden mit einer Form. Neue Spalte
   `asteroids.kind`: `asteroid | debris | freighter | ruin | megastructure`, Default `asteroid`.
   Salvager werden zugewiesen, bauen mit ihrer Abbaurate ab, liefern und fliegen erneut, bis das
   Ziel leer ist. Nur das automatische Weiterfliegen zum nächsten Ziel bekommen sie nicht.
   - Befund im Code: Bergung wurde nie an das heutige Mining angeglichen. Ein Bergungsauftrag holt
     die Fracht bei Ankunft auf einmal, braucht pro Flug einen neuen Auftrag und nutzt die
     Abbaurate der Salvager nie. Der Mining-Pfad kann Salvager schon (`createAsteroidAssignment`
     prüft keine Rolle), nur die Autonomie schließt sie aus.
   - Regel in `canMineAsteroid`: `asteroid` nur Miner, alle anderen Formen nur Salvager. Sie gilt
     damit in API, Autonomie, Bots und Lade-Formular zugleich.
   - Folge: Die eigene Bergung (`salvage_missions`, `services/combat/salvage.ts`, Reisezweck
     `salvage`, `DebrisLayer`, Bot-Ziel für Trümmer) fällt weg. Kampf und Vernichtung legen statt
     eines Trümmerfelds einen Asteroiden `kind: 'debris'` an.
   - Abhängigkeit: `canMineAsteroid` liegt noch uncommittet im Arbeitsverzeichnis. Diese Änderung
     muss zuerst landen.
2. **Sterne und Planeten liegen als öffentliche Sektormetadaten** in einer neuen Spalte
   `sectors.features` (jsonb) und kommen mit `GET /world/sectors`. Grund: Felder werden nicht
   persistiert, und den ganzen Sektor bei jeder Anfrage neu zu erzeugen wäre teuer. Die Daten
   entstehen in derselben Transaktion wie der Sektor in `ensureSector`.
3. **Die Form ist von weitem sichtbar, die Klasse erst mit Scanner.** Das entspricht der heutigen
   Regel: Größe sichtbar, Zusammensetzung erst gescannt. Anders als bei Asteroiden zeigen Wracks
   Kyber und Astatin auch ohne Forschung (Entscheidung nach dem ersten Playtest).

## Scheibe 1: Sterne (nur Optik)

Neue Datei `apps/api/src/lib/world-gen/sector-features.ts`, Tests in
`apps/api/test/unit/sector-gen.test.ts`. Stil: Der Stern sieht aus wie die Asteroiden
(halbrealistische 3D-Kugel, 128 px, weiche Schattierung). Der Stern leuchtet trotzdem, weil das
Leuchten im Code entsteht und nicht im Bild.

**1.1 Ein Stern pro 2×2-Sektorblock**

- Umgesetzt, nach der ersten Sichtprüfung angepasst: Ein Stern pro Sektor leuchtete die Karte zu
  voll aus. Jetzt wählt der eigene Seed eines 2×2-Blocks (`${worldSeed}:star:${bx}:${by}`) den
  Sektor mit Stern, unabhängig davon, welcher Sektor zuerst entsteht. Keine Doppelsterne.
- Farbe und Größe hängen zusammen und sind gewichtet: rot klein und häufig, orange und gelb
  mittel, weiß und blau groß und selten.
- Der Stern hält Abstand zu Feldern, Eckwolken und Startertaschen.

**1.2 Planeten: vorerst entfernt**

- Erst im leeren Raum, dann im Zentrum eines Felds getestet. Beide Male zu dominant; ob Planeten
  zur Spielphilosophie passen, ist offen. Bis zur Entscheidung erzeugt der Generator keine.

**1.3 Persistieren und ausliefern**

- Migration `0031_sector_features.sql` (0030 ist durch `0030_bot_callsigns` belegt):
  `features jsonb not null default '{}'`, Schema-Export.
- Red (Integration): `ensureSector` speichert die Features in derselben Transaktion;
  `GET /world/sectors` liefert pro Sektor `features`. `SectorMapResponse.sectors` in
  `packages/shared/src/world-mission.ts` erweitern, Typ `SectorFeatures` daneben.
- Green: `insertSectorIfAbsent` nimmt `features` mit, Route gibt sie durch. Sterne sind öffentlich, keine Filterung nach Scanner.
- `known-limit:` Sektoren aus der Zeit vor der Migration haben leere Features, bis die Welt neu
  erzeugt wird. Aufheben, falls vor dem ersten Deploy keine Neuerzeugung stattfindet.

**1.4 Frontend: Stern**

- `SectorLayer.ts` zeichnet den Stern hinter den Asteroiden aus drei Teilen:
  - Körper: Sprite `star.webp` in Sternfarbe getönt, Größe nach `size`. Das Bild ist
    selbstleuchtend: hell in der Mitte, dunklerer Rand, kein Licht von oben links.
  - Korona: enges, helles `glowTexture`-Sprite, `blendMode: 'add'`, Sternfarbe.
  - Halo: weites, schwaches `glowTexture`-Sprite, `blendMode: 'add'`. Es behält beim Herauszoomen
    seine Bildschirmgröße bei und bleibt so als Orientierungspunkt sichtbar.
- Bewegung: Korona pulsiert langsam um wenige Prozent, der Körper dreht sich kaum merklich. Beides
  im vorhandenen Tick, kein eigener Timer.
- Platzhalter bis zum Bild: heller Kreis in Sternfarbe mit demselben Glow.

**1.5 Prüfung**

- Sichtprüfung im Browser bei drei Zoomstufen: Stern ist herausgezoomt noch zu finden und verdeckt
  hineingezoomt keine Asteroiden oder Stationen.

## Scheibe 2: Bergung auf den Mining-Pfad

Betrifft rund 68 Dateien, die Trümmer oder Bergung kennen, davon viele Tests und Playtest-Werkzeuge.
Am Ende gibt es einen Pfad weniger.

**2.1 Spalte und Typ**

- Migration `0028_asteroid_kind.sql`: `kind varchar(16) not null default 'asteroid'` mit
  Check-Constraint, Schema-Export. Umgesetzt mit `asteroid` und `debris`; Scheibe 3 und 4
  erweitern den Check um ihre Formen.
- `AsteroidKind` in `packages/shared`; `VisibleAsteroid` und `GeneratedAsteroid` bekommen `kind`.
  Das Map-Repository liest die Spalte mit.

**2.2 Wer was abbaut**

- Red (Unit, `packages/game-config`): `canMineAsteroid(key, size, kind)`: Miner nur an
  `asteroid` (Massiv weiter nur Titan), Salvager nur an allen anderen Formen.
- Green: Parameter ergänzen, die vier Aufrufer anpassen (`assignment.ts`, `autonomy.ts`,
  `bot/goals/shared.ts`, `AssignMinersForm.vue`). Die Autonomie behält ihren Rollencheck: Salvager
  fliegen nach einem leeren Ziel heim.
- Red (Integration): Ein Miner wird an einem Trümmerasteroiden abgewiesen, ein Salvager an einem
  normalen Asteroiden.

**2.3 Kampf und Vernichtung legen Trümmerasteroiden an**

- Red (Integration): Nach einem Kampf mit Verlusten liegt am Kampfort ein Asteroid
  `kind: 'debris'` mit einer Ader pro Ressource aus den Verlusten. Dasselbe nach einer
  Vernichtung. Die bestehenden Tests in `combat.behavior.test.ts` und
  `station-destruction.behavior.test.ts` werden im Red-Schritt darauf umgeschrieben.
- Green: `createDebrisFromLosses` schreibt Asteroid und Adern statt `debris_fields`. Größe aus
  der Menge nach den vorhandenen Grenzen von `ASTEROID_RESOURCE_AMOUNT`.
- Ein leerer Trümmerasteroid wird wie ein leerer Asteroid behandelt (`deleteAsteroid`).

**2.4 Salvager bauen in Schleife ab**

- Red (Integration): Ein Collector wird einem Trümmerasteroiden zugewiesen, baut über seine
  Abbaurate ab, liefert und fliegt erneut, bis das Ziel leer ist; danach kehrt er heim. Zweiter
  Test: Zwei Spieler bergen dasselbe Ziel gleichzeitig, die Summe überschreitet den Vorrat nie.
- Green: sollte ohne neuen Code grün sein; sonst die kleinste Änderung im Mining-Pfad.

**2.5 Salvager an Miner angleichen**

- Heute: Ein Start-Miner (Mole, Fracht 100, 600/h) füllt seinen Laderaum in 10 min, ein Collector
  (250, 250/h) in 1 h, ein Reclaimer (800, 1.000/h) in 48 min.
- Ziel: ähnliche Füllzeit wie die Miner gleicher Stufe. Startwerte: Collector 1.500/h (10 min),
  Reclaimer 4.000/h (12 min, vergleichbar mit Titan 400 / 1.600/h = 15 min). In
  `packages/game-config/src/spacecrafts.ts` ändern und die Zahlenziele im Design-Kompass
  ergänzen.
- Ein Unit-Test sichert ab, dass jeder Salvager seinen Laderaum höchstens 15 min lang füllt.

**2.6 Alte Bergung löschen**

- Migration `0029_drop_salvage.sql`: `salvage_missions` und `debris_fields` löschen, Reisezweck
  `salvage` aus dem Enum entfernen. Keine Datenübernahme: Im Testsystem gibt es keine
  Trümmerfelder, und es gibt noch keinen Deploy.
- Löschen: `services/combat/salvage.ts`, Repository `debris-fields.ts`, Bergungsrouten,
  `DebrisLayer.ts`, Bergungsform im Frontend, Bergungsereignisse in Logbuch und Playtest-
  Werkzeugen. Dabei jede Stelle auf einen Ersatz im Mining-Pfad prüfen, nicht nur löschen.

**2.7 Bots**

- Red: Ein Bot mit Collector und einem sichtbaren Trümmer- oder Wrackasteroiden mit gebrauchter
  Ressource weist den Collector über die Mining-Zuweisung zu.
- Green: `bot/goals/salvage.ts` erzeugt Kandidaten aus sichtbaren Asteroiden mit Salvager-Form
  statt aus Trümmerfeldern.

**2.8 Frontend**

- Trümmerasteroiden zeichnet `AsteroidLayer.ts` mit eigener Textur nach `kind`. Bis ein Bild da ist,
  bleibt der heutige Trümmermarker als Optik.
- Das Lade-Formular bietet an Trümmern und Wracks nur Salvager an, an Asteroiden nur Miner; das
  folgt aus `canMineAsteroid`.
- E2E: Kampf erzeugt Trümmer, Spieler weist Collector zu, Lieferung kommt an.

## Scheibe 3: Frachterwracks

Konfiguration in `apps/api/src/lib/world-config.ts` unter `WRECKS`, Tests in
`apps/api/test/unit/sector-gen.test.ts` und `asteroid-gen.test.ts`. Abbau, Regeln und Bots kommen
aus Scheibe 2.

**3.1 0–4 Frachter pro Sektor**

- Red: Über ein festes Koordinatenraster liegt die Zahl der Frachter pro Sektor bei 0–4, alle
  Werte kommen vor. Frachter halten `ASTEROID_MIN_DISTANCE` zu allem und Abstand zu Plätzen wie
  Hintergrund-Asteroiden.
- Green: eigener RNG-Strang `${seed}:wrecks`, Platzierung über das vorhandene räumliche Raster.

**3.2 Größe und Inhaltsklasse**

- Red: Frachter haben klein ~1.000–3.000, mittel ~3.000–8.000 oder groß ~8.000–20.000.
  Klassen etwa 70/25/5 über viele Sektoren:
  - normal: drei Adern Carbon, Titanium, Hydrogenium;
  - rare: eine oder beide seltene Ressourcen, dazu Grundressourcen, eine fehlt immer;
  - very rare: nur Kyber und Astatin.
- Red: In der Startwelt sind alle Frachter normal.
- Green: Adern über das vorhandene `buildAsteroid` mit eigener Aufteilung statt der
  Asteroid-Gewichte 0,7/0,25/0,05, damit die dritte Ader nicht fast leer ist.

**3.3 Frontend**

- `AsteroidLayer.ts`: Frachter nehmen `wreck1–4.webp` (aus der Id gewählt wie heute), drehen sich
  langsam. Glow nach Klasse aus den gescannten Adern (`resourceColor`), ungescannt neutral. Bis die
  Bilder da sind: Asteroidtextur mit grauem Tint.
- Vitest für die Texturwahl nach `kind`.

## Scheibe 4: Stationsruine und Megastruktur

**4.1 Ruine räumt ihren Umkreis**

- Red: In etwa 9 % der Sektoren außerhalb der Startwelt liegt eine Ruine mit ~20.000 (davon
  ~70 % Kyber oder Astatin nach `rareResourceForSector`). Kein Asteroid und kein Frachter liegt
  näher als `WRECKS.RUIN_CLEAR_RADIUS` (Startwert 1.200). Kein Stationsplatz liegt in diesem
  Radius.
- Green: Ruine nach den Plätzen platzieren, dann Feld- und Hintergrundkandidaten im Radius
  verwerfen, wie heute bei Plätzen.

**4.2 Megastruktur dünnt den Sektor aus**

- Red: In etwa 2 % der Sektoren außerhalb der Startwelt liegt eine Megastruktur mit ~80.000
  (~70 % selten). Der Sektor hat 1–2 Felder und halben Hintergrund. Ruine und Megastruktur kommen
  nie zusammen vor.
- Green: Wurf vor der Feldzahl im `layoutRng`, damit die Feldzahl davon abhängen kann.
- Red: Plätze finden trotzdem ihre Startertasche (bestehender Test über diese Sektoren laufen
  lassen).

**4.3 Frontend**

- Ruine: Sprite `ruin.webp`, schwacher Staubschleier am Rand des leeren Radius, rotes Warnlicht
  blinkt.
- Megastruktur: Sprite `megastructure.webp` (512 px), pulsierendes Leuchten, bleibt beim
  Herauszoomen sichtbar, solange sie im Scanner liegt.

## Scheibe 5: Weltbericht und Playtest

- `apps/api/src/tools/world-report.ts` bekommt `--radius` und `--seeds`. Er zählt pro Seed
  Frachter nach Klasse, Ruinen und Megastrukturen und gibt die Entfernung der nächsten Ruine und
  Megastruktur zur Startwelt in Sektoren aus.
- Playtest: zehn Seeds mit Radius 8. Ziel ist, dass ein aktiver Spieler in der ersten Woche eine
  Ruine in Reichweite seiner Drohnen findet. Danach die Anteile in `WRECKS` anpassen (1 % für
  Megastrukturen gilt als eher zu wenig).
- `npm run playtest:baseline` danach einmal laufen lassen und prüfen, ob Bots Trümmer und Wracks
  bergen.

## Scheibe 6: Bilder

Läuft parallel zu den Scheiben 1–4, blockiert nichts, weil jede Scheibe einen Platzhalter hat.

- Prompts für das Bild-Tool wie besprochen (Basis-Prompt plus Objekt), transparent, 128 px; die
  Megastruktur 512 px. Der Basis-Prompt liegt nicht im Repo; er gehört bei der ersten Bildrunde
  hierher.
- Dateien in `apps/frontend/public/assets/map/`: `star.webp`,
  `debris.webp`, `wreck1–4.webp`, `ruin.webp`, `megastructure.webp`.
- Vorschlag für den Stern: „Semi-realistic 3D rendered star sphere, same style as a 128 px
  asteroid sprite set: soft painterly shading, crisp silhouette, transparent background, no outer
  glow, no lens flare. Self-luminous: brightest in the center, gentle limb darkening toward the
  edge, visible surface granulation, two or three small dark sunspots, tiny prominences on the
  rim. Pale warm white-yellow so it can be tinted in code. Centered, 128x128.“

## Scheibe 7: Planeten als Dauerquelle (zurückgestellt)

Zurückgestellt, solange Planeten aus Scheibe 1 entfernt sind. Entschieden: Planeten sind Dauerquellen, geben aber weniger als Asteroiden. Eisplanet liefert
Hydrogenium, Felsplanet Carbon, Lavaplanet Titanium. Begonnen wird nach Scheibe 5; vorher eigener
Plan mit diesen Eckpunkten:

- Ein abbaubarer Planet ist ein Asteroid mit `kind: 'planet'` und einer Ader; die Ressource der
  Ader bestimmt das Aussehen. Damit gelten Zuweisung, Sichtbarkeit und Autonomie wie bei
  Asteroiden, abgebaut wird mit Minern.
- Die Ader leert sich nie: `claim.ts` zieht bei Planeten nichts ab. Das ist eine bewusste
  Ausnahme von „endliche Vorräte“ und kommt in `docs/world-generation.md`.
- „Weniger“ heißt: geringere Abbaurate pro Zyklus, Startwert 25 % der normalen. Per Playtest
  prüfen, dass ein Planet nie besser ist als ein voller Asteroid gleicher Entfernung.

## Nicht in diesem Plan

- Öffentliches Leuchten einer Megastruktur auf der Sektorkachel (Entscheidung nach dem Playtest).
- Wirkung von Sternen auf das Spiel.
- Autonomes Weiterfliegen der Salvager zum nächsten Trümmer oder Wrack.
