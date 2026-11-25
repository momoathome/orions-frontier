# Spec: Sektoren, Stationsplätze, Expedition und Kolonie

Status: umgesetzt (Abweichungen im [Umsetzungsplan](./sector-expansion-plan.md#abweichungen)). Grundlage: [Design-Kompass](./design-compass.md), Backlog-Punkt
„Kolonie und Expedition überarbeiten“.

## Ziel

Das Universum ist theoretisch unendlich und wächst nur dort, wo Spieler es brauchen. Asteroiden
regenerieren nicht. Wer seine Umgebung leergefördert hat, erkundet neue Sektoren und gründet dort
eine Station. Der Spielerablauf:

1. Flüge zu den Asteroiden der Heimat werden länger, die Felder leeren sich.
2. Der Spieler schickt eine Voyager-Drohne in einen unbekannten Nachbarsektor. Der Sektor entsteht
   und ist für alle entdeckt.
3. Auf der Karte wählt er einen freien Stationsplatz nah an einem Feld.
4. Er schickt ein Kolonieschiff mit selbst gewählter Fracht. Bei Ankunft entsteht die Station mit
   dieser Fracht als Startbestand.
5. Neuspieler wählen ihren Startplatz aus denselben freien Plätzen.

## Nicht Teil dieser Spec

- Asteroiden-Nachschub oder Regeneration;
- reichere Sektoren nach außen (alle Sektoren folgen denselben Regeln);
- Vorrechte für den Entdecker eines Sektors;
- Logistik zwischen eigenen Stationen.

## 1. Ein Sektortyp

Die Rollen `settlement` und `frontier` und die Umwandlung zwischen ihnen entfallen. Jeder Sektor
entsteht mit demselben Generator, deterministisch aus Welt-Seed und Koordinaten.

- **Felder:** 3, 4 oder 5, gewählt aus dem Sektor-Seed, je 12 Asteroiden wie heute. Der Hintergrund
  hängt an der Feldzahl: 3 → 48, 4 → 40, 5 → 30. Das sind die heutigen Werte beider Rollen plus eine
  Stufe; es entsteht keine neue Verteilungslogik, nur mehr Streuung.
- **Seltener Schwerpunkt:** Der Sektor-Seed entscheidet, ob ein Sektor einen Schwerpunkt hat
  (25 %). Wenn ja, gilt die bestehende Paritätsregel (gerade Summe → Kyber, ungerade → Astatine) und
  ein Feld hat den seltenen Rohstoff als Primärader. Ohne Schwerpunkt bestehen alle Felder aus
  Grundrohstoffen.
- Die Sektoren der Startwelt (`INITIAL_SECTOR_RADIUS`, heute 3 × 3) haben nie einen Schwerpunkt.
  Seltene Rohstoffe gibt es damit nur durch Erkunden.
- Größenverteilungen und Mindestabstände bleiben wie heute.

## 2. Stationsplätze

- Jeder Sektor erhält beim Erzeugen **6–8 Plätze**, die Zahl aus dem Sektor-Seed.
- Plätze haben keinen Typ mehr (`player`/`bot` entfällt). Jeder freie Platz steht Neuspielern,
  Kolonisten und Bots offen.
- **Die Startertasche hat Vorrang.** Um jeden Platz bleibt so viel Raum frei, dass eine Startertasche
  passt (`STARTER_POCKET.MAX_DIST` plus Mindestabstand zu Feldern und Hintergrund). Innerhalb dieser
  Grenze liegen Plätze möglichst nah an Feldern.
- Ein Platz ist **frei**, **reserviert** (ein Kolonieschiff ist unterwegs) oder **belegt**. Die
  Reservierung beginnt beim Start und gilt bis zur Ankunft. Zwei Kolonisten können denselben Platz
  nicht gleichzeitig beanspruchen.
- Wird eine Station vernichtet, ist ihr Platz wieder frei (wie heute).
- Plätze und ihr Zustand sind öffentlich, wie Stationspositionen. Ein belegter Platz verrät nur eine
  Station, die ohnehin auf der Karte steht.

## 3. Neuspieler und Neustart

Registrierung und Neustart nach Verlust der letzten Station nutzen heute schon denselben Weg
(`POST /stations`, `FoundStationForm`). Daraus wird eine Startplatzwahl auf der Karte:

- Das System trifft eine **Vorauswahl**: den freien Platz, der dem Zentrum am nächsten liegt.
- Der Spieler sieht die ganze Karte mit dieser Vorauswahl und kann jeden anderen freien Platz
  wählen.
- **Kein Vorteil durch die Startansicht.** Ein Spieler ohne Station hat keine Scannerabdeckung. Er
  sieht also nur, was alle außerhalb ihrer Abdeckung sehen: Stationen mit Name, Position und
  Besitzerart, Asteroiden nur als Position ohne Details, keine Trümmer und keine Flotten. Dazu kommt
  der Score aus der öffentlichen Rangliste.
- Die Startertasche entsteht erst bei der Gründung, ist vorher also nicht sichtbar.
- Ist der gewählte Platz inzwischen belegt, schlägt die Gründung fehl und die Ansicht lädt neu.
- Sind keine Plätze mehr frei, öffnet das System einen neuen Sektor neben einem bekannten, möglichst
  nah am Zentrum. Dessen Plätze erscheinen in der Ansicht.

## 4. Bots

- Neue Bots entstehen nur mit einem Neuspieler: **1–2 pro Neuspieler**, die Zahl aus dem Seed des
  Neuspielers.
- Sie entstehen nur im Sektor, den der Neuspieler als Startplatz gewählt hat, und nur auf dort noch
  freien Plätzen. Sind weniger Plätze frei, entstehen entsprechend weniger oder keine Bots. Neue Bots
  öffnen keinen Sektor.
- Expeditionen und Kolonien erzeugen keine neuen Bots.
- Bestehende Bots erkunden und kolonisieren wie Spieler: dieselbe Drohne, dasselbe Kolonieschiff,
  dieselben Plätze und derselbe Service. Dadurch öffnen auch Bots neue Sektoren.

## 5. Voyager-Drohne (Expedition)

- Die Station startet eine Drohne gegen Ressourcen. Sie wird nicht in der Werft gebaut und bindet
  kein Schiff.
- **Einweg:** Die Drohne fliegt zum Zentrum des Zielsektors. Bei Ankunft entsteht der Sektor
  idempotent und ist für alle entdeckt. Die Drohne kehrt nicht zurück.
- Ziele sind wie heute nur unbekannte Nachbarsektoren bekannter Sektoren.
- Voraussetzung bleibt Long-Range Survey. Gleichzeitig fliegen höchstens 1 + Frontier Charter
  Drohnen pro Account.
- Startwerte (Playtest):

  | Wert    | Startwert                                        |
  | ------- | ------------------------------------------------ |
  | Kosten  | 400 Hydrogenium, 150 Carbon, 150 Titanium        |
  | Tempo   | 150 (schneller als jedes Schiff, Merlin hat 120) |
  | Bauzeit | keine, die Kosten werden beim Start gebucht      |

  Hydrogenium-lastig, damit der Rohstoff einen eigenen Zweck bekommt.

## 6. Kolonieschiff

Neue Schiffsrolle `colony`. Ein Schiff zum Start, in der Werft gebaut.

- Die **Kolonisationskosten stecken im Schiffspreis** und steigen nicht mit der Stationszahl.
  `calculateColonizationCost` und der Faktor 1,5 entfallen. Die Grenze bleibt das Stationslimit aus
  der Forschung (Colony Logistics, Frontier Charter).
- Beim Senden wählt der Spieler einen freien Platz in einem bekannten Sektor und die **Fracht**:
  welche Ressourcen in welcher Menge, bis zum Frachtraum des Schiffs. Die Fracht wird in derselben
  Transaktion vom Lager der Ursprungsstation abgebucht.
- **Mindestfracht** ist der Startbestand einer neuen Station bei der Registrierung
  (`INITIAL_RESOURCES`: 250 Carbon, 300 Titanium, 275 Hydrogenium). Das Lade-Modal ist damit
  vorbelegt, der Server lehnt weniger ab. So kann jede Kolonie ihren ersten Mole bauen und hängt
  nicht fest.
- Bei Ankunft entsteht die Station auf dem Platz mit Startgebäuden wie heute. Ihr Startbestand ist
  genau die Fracht, gedeckelt durch das Lager der neuen Station. Das Schiff ist verbraucht. Die
  Kolonie erhält keine weiteren Schiffe; ihren ersten Miner baut sie aus der Fracht.
- Wird die Ursprungsstation während des Flugs vernichtet, fliegt das Schiff weiter und gründet die
  Kolonie.
- Bomber und Kampfschiffe können das Kolonieschiff unterwegs nicht abfangen (keine Kämpfe auf
  Reisen, wie heute).
- Startwerte (Playtest):

  | Wert       | Startwert                                       |
  | ---------- | ----------------------------------------------- |
  | Key, Name  | `settler`, Settler                              |
  | Rolle      | `colony`                                        |
  | Angriff    | 0                                               |
  | Verteidig. | 20                                              |
  | Fracht     | 2.000 (etwa das 2,4-Fache der Mindestfracht)    |
  | Tempo      | 60 (langsamer als Mole und Titan)               |
  | Crew       | 10                                              |
  | Bauzeit    | 1.800                                           |
  | Kosten     | 8.000 Carbon, 8.000 Titanium, 3.000 Hydrogenium |
  | Freischalt | Colony Logistics 1, Shipyard 4                  |

  Die Kosten entsprechen der heutigen Gebühr für die erste Kolonie. Sie passen ab Warehouse Stufe 3
  ins Lager, und die Bots gründeten damit im Playtest vom 2026-10-29 die zweite Station nach 31–52 Stunden. Die Fracht passt
  in das Lager einer neuen Station (Warehouse Stufe 1: 5.000).

## 7. Karte

- Sektorgrenzen werden gezeichnet. Der Ring unbekannter Nachbarsektoren erscheint als
  Nebel-Kachel, sonst nichts. Ein Klick startet die Drohne.
- Freie Plätze sind Marker. Ein Klick öffnet „Kolonie gründen“ mit Flugzeit, Schiffswahl und
  Fracht, bei Neuspielern „Hier starten“.
- Die Listen im Frontier-Tab entfallen; dort bleiben nur die laufenden Missionen.
- Die Karte markiert die Zielstation eines eingehenden Angriffs (Backlog-Punkt 1) über dieselbe
  Markerlogik, sofern das ohne Mehraufwand geht.

## 8. Welt neu erzeugen

Es gibt nur Testdaten. Die Welt wird nicht migriert, sondern neu erzeugt. Die Schemaänderungen
bekommen trotzdem eine SQL-Migration mit Schema-Export (AGENTS.md), dürfen aber bestehende Welt- und
Spielerdaten verwerfen.

## Umsetzung

Reihenfolge, jeweils mit `npm run verify`. Die Testschritte stehen im [Umsetzungsplan](./sector-expansion-plan.md).

1. **Generator und Plätze** (Abschnitte 1, 2, 8): ein Sektortyp, zufällige Felder und Schwerpunkt,
   6–8 Plätze mit Freiraum für die Startertasche, Migration und neue Welt.
2. **Startplatzwahl und Bots** (Abschnitte 3, 4): Vorauswahl, Wahl auf der Karte, Bots pro
   Neuspieler.
3. **Voyager-Drohne** (Abschnitt 5).
4. **Kolonieschiff** (Abschnitt 6): Schiff, Fracht, Reservierung, Gründung, Bots.
5. **Karte** (Abschnitt 7) und Abbau der Listen im Frontier-Tab.

Danach folgt der neue Playtest (Backlog-Punkt 3).

Betroffene Stellen (Auswahl): `lib/world-gen/sector-gen.ts`, `lib/world-config.ts` (`DISTRIBUTION`,
`STATION_CAPACITY`, `BOTS_PER_SETTLEMENT`), `services/map/sector.ts` (`settleFrontierSector`,
`openNextSettlementSector`), `services/station/station.ts` (`createStation`),
`services/missions/world-mission.ts`, `services/bot/provision.ts`, `bot/goals/expansion.ts`,
`game-config` (`spacecrafts.ts`, `resources.ts`), `shared` (Sektorrolle, Payloads),
`FrontierTab.vue`, `FoundStationForm.vue`, eine neue Kartenebene, eine Migration mit Schema-Export,
`docs/world-generation.md`.

## Akzeptanzkriterien und Tests

Je ein fokussierter Test:

- Derselbe Seed erzeugt dieselben Felder, denselben Schwerpunkt und dieselben Plätze.
- Jeder Platz lässt Raum für eine vollständige Startertasche.
- Zwei Kolonieschiffe auf denselben Platz: genau eines startet, das andere wird abgelehnt.
- Zwei Neuspieler auf denselben Platz: genau einer gründet dort.
- Die Startansicht eines Spielers ohne Station liefert keine Asteroidendetails, Trümmer oder
  Flotten.
- Ein Neuspieler erzeugt 1–2 Bots nur auf freien Plätzen seines Sektors; bei vollem Sektor keine.
  Expedition und Kolonie erzeugen keine neuen Bots.
- Die Sektoren der Startwelt haben keinen seltenen Schwerpunkt.
- Ein Kolonieschiff mit weniger als der Mindestfracht wird abgelehnt.
- Eine Drohne legt den Sektor genau einmal an und kehrt nicht zurück; das Limit zählt fliegende
  Drohnen.
- Das Kolonieschiff bucht die Fracht atomar ab; die Kolonie startet mit genau dieser Fracht.
- Eine Kolonie entsteht auch, wenn die Ursprungsstation während des Flugs vernichtet wurde.
- Ein Bot kolonisiert über denselben Service.

## Offen für den Playtest

- Alle Werte der Drohne und des Kolonieschiffs sind Startwerte.
- Ohne steigende Kolonisationskosten bremst nur noch das Stationslimit aus der Forschung. Der
  Playtest misst, ob die dritte Station zu schnell auf die zweite folgt.
