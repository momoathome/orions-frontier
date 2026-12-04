# Umsetzungsplan: Rohstoffvorrat im Sektor

Status: umgesetzt am 2026-12-04 mit den Entscheidungen A–C, siehe
[Entscheidungen](#entscheidungen). Arbeitsweise, Testbefehle und Commit-Regeln wie im
[Sektor-Plan](./sector-expansion-plan.md#arbeitsweise-red--green--refactor).

## Problem

Ein Sektor hält im Schnitt 1,9 Mio. Rohstoffe für 6–8 Stationen. Teilt man jeden Asteroiden auf
alle Plätze auf, die ihn im Umkreis von 6.000 erreichen, bleiben pro Platz im Median 267.000
(mindestens 137.000), davon 4.000 Kyber und 3.000 Astatine. Schon alle Gebäude auf Stufe 10
kosten 379.000, davon 18.000 Kyber.

Seltene Rohstoffe sind zusätzlich dreimal knapper als Grundrohstoffe: Die Kosten verlangen 7–9 %
Kyber und Astatine, die Karte liefert 2,8 %.

Die Kyber-Regel vom 03.12. (ein kleiner Kyber-Asteroid im Umkreis von 3.000 um jeden Platz) gilt
nur für danach erzeugte Sektoren und bringt etwa 3.000 Kyber. Sie löst das Problem nicht.

## Ziel A

**Der Heimatsektor trägt jede Station eines voll belegten Sektors bis:** alle Gebäude und die
Verteidigung auf Stufe 12, Forschung Tier 1–3 komplett und Tier 4 zur Hälfte. Alles darüber kommt
aus Kolonien, neuen Sektoren und später dem Meteoritenschauer (Backlog 7).

| Bedarf pro Station | Gesamt     | Kyber                           | Astatine |
| ------------------ | ---------- | ------------------------------- | -------- |
| Gebäude 12         | 930.000    | 52k                             | 13k      |
| Verteidigung 12    | 123.000    | 4k                              | 2k       |
| Forschung Tier 1–3 | 521.000    | –                               | –        |
| Forschung Tier 4/2 | 978.000    | 89k                             | –        |
| **Ziel A**         | **2,55 M** | **145k** (nach Scheibe 2: 131k) | **15k**  |

Das ist etwa das Neunfache von heute.

## Ergebnis der Simulation

Sechs Seeds (`orions-frontier-v8`, `alpha` … `echo`), Plätze der 3×3-Startwelt, Asteroiden aus
5×5 Sektoren, jeder Asteroid geteilt durch alle Plätze, die ihn im Umkreis von 6.000 erreichen.

|                           | Heute       | Neu             |
| ------------------------- | ----------- | --------------- |
| Vorrat pro Sektor         | 1,92 M      | 17,7 M          |
| Asteroiden pro Sektor     | 93          | 91              |
| Anteil Kyber und Astatine | 2,8 %       | 8,5 %           |
| Pro Platz, Median (Min.)  | 267k (137k) | 2,54 M (1,53 M) |
| Kyber pro Platz           | 4k (2k)     | 134k (66k)      |
| Astatine pro Platz        | 3k (1k)     | 76k (21k)       |
| Vorrat in large / massive | 30 % / 39 % | 67 % / 30 %     |

Der Median trifft Ziel A, der schwächste Platz erreicht 60 %. Die Zahl der Asteroiden bleibt
gleich; der Zuwachs kommt aus größeren Asteroiden.

## Scheibe 1: Generator (Option 4)

Alle Werte in `apps/api/src/lib/world-config.ts`:

| Wert                               | Heute            | Neu                                                         |
| ---------------------------------- | ---------------- | ----------------------------------------------------------- |
| `FIELD_SIZE_WEIGHTS`               | 40 / 35 / 20 / 5 | 15 / 25 / 50 / 10                                           |
| `ASTEROID_RESOURCE_AMOUNT.large`   | 45.000–84.000    | 400.000–600.000                                             |
| `ASTEROID_RESOURCE_AMOUNT.massive` | 240.000–420.000  | 1.000.000–1.600.000                                         |
| `BACKGROUND_SIZE_WEIGHTS`          | 80 / 20 / 0 / 0  | 60 / 40 / 0 / 0                                             |
| `RARE_FIELD_SIZE_WEIGHTS`          | 70 / 30 / 0 / 0  | 30 / 40 / 30 / 0                                            |
| `SLOT_KYBER_SIZE_WEIGHTS`          | small            | medium                                                      |
| neu `FIELD_SECONDARY_RESOURCES`    | –                | Carbon 20, Titanium 20, Hydrogenium 20, Kyber 6, Astatine 2 |

(Größengewichte in der Reihenfolge small / medium / large / massive.)

- **Small und medium bleiben unverändert.** Die Startertasche besteht aus ihnen, der frühe
  Spielverlauf ändert sich also nicht.
- **Seltenes als Nebenader:** Felder wählen ihre Hauptader weiter nur aus Grundrohstoffen; Neben-
  und Spurenadern kommen aus `FIELD_SECONDARY_RESOURCES`. Massive Asteroiden tragen Seltenes
  weiterhin nur als Spurenader (bestehende Regel `majorPoolForSize`). Der Generator braucht dafür
  einen zweiten Pool beim Aufruf von `addAsteroid` für Felder; Hintergrund und Ecken bleiben, wie
  sie sind.
- **Massive nur mit Titan:** 30 % des Vorrats liegen in massiven Asteroiden, die nur der Titan
  abbaut. Ziel A ist ohne sie zu 70 % erreichbar; für die zweite Hälfte von Ziel A wird der Titan
  zum Werkzeug.
- `world:report` bekommt `--supply`: die Tabelle oben (Vorrat pro Sektor und fairer Anteil pro
  Platz, auch für Kyber und Astatine) über mehrere Seeds. Damit wurden die Werte gefunden, und
  damit werden spätere Änderungen geprüft.
- `docs/world-generation.md`: Abschnitte „Seltene Ressourcen“ und „Erschöpfung und Balance“ mit den
  neuen Werten; die Baseline „3 bis 9 Tage Referenzvorrat“ neu messen.
- Red (Unit): In der Startwelt von `DEV_WORLD_SEED` liegt der faire Anteil pro Platz im Median bei
  mindestens 2,3 Mio. und der Anteil seltener Rohstoffe über 6 %. Bestehende Tests in
  `sector-gen.test.ts` und `asteroid-gen.test.ts` laufen weiter (Starter-Pocket, keine seltene
  Haupt- oder Nebenader in massiven Asteroiden, Kyber an jedem Platz).

## Scheibe 2: Kosten seltener Rohstoffe (Option 5)

Der seltene Anteil der Gebäudekosten wächst ab seiner Freischaltstufe nur um ×1,4 pro Stufe statt
mit dem Faktor des Gebäudes (1,45–1,6). Die Menge auf der Freischaltstufe bleibt gleich, die
Grundrohstoffe bleiben gleich.

| Alle Gebäude bis | Kyber heute | Kyber neu | Astatine heute | Astatine neu |
| ---------------- | ----------- | --------- | -------------- | ------------ |
| Stufe 12         | 52k         | 38k       | 13k            | 12k          |
| Stufe 15         | 205k        | 117k      | 85k            | 66k          |
| Stufe 20         | 1.873k      | 663k      | 867k           | 435k         |

- Umsetzung in `scaledUpgradeCosts` (`packages/game-config/src/upgrade-cost.ts`): optionaler
  `rareFactor` in `UpgradeCostConfig`, den nur Gebäude setzen. Verteidigung (zusammen 6k Kyber bis
  Stufe 15) und Forschung bleiben unverändert.
- Ziel A kostet damit 131k Kyber; der Median-Platz hat 134k.
- Red (Unit): Kyber-Kosten des Core auf Stufe 8 unverändert, auf Stufe 12 gleich
  `40 × 1,6^7 × 1,4^4`, gerundet; der Unit-Test „das nächste Upgrade passt ins Lager“ bleibt grün.
- `docs/station-capacities.md` und `docs/research.md` nur, wo sie Kyber-Mengen nennen.

## Scheibe 3: Wracks (Option 2)

Neben Asteroiden mit 400.000+ werden Frachter mit 1.000–20.000 bedeutungslos. Wracks bleiben ein
Bonus, aber einer, der sich lohnt:

- Frachtermengen ×5 (small 5.000–15.000, medium 15.000–40.000, large 40.000–100.000).
- Ruine 100.000 statt 20.000, Megastruktur 400.000 statt 80.000; Seltenes-Anteil unverändert 50 %.
- Häufigkeiten bleiben gleich. In der Startwelt siehe Entscheidung B.
- Red: bestehende Wrack-Tests mit den neuen Spannen; `world:report --seeds` zeigt die Verteilung.

## Scheibe 4: Abschluss

- `npm run verify`, dazu ein Playtest-Lauf (`compose.playtest.yaml`) mit Vergleich: Erreichen Bots
  Gebäude 12 im Heimatsektor, ohne dass er leerläuft?
- Bestehende Welt nach Entscheidung A behandeln.
- Status dieses Plans auf „umgesetzt“.

## Entscheidungen

Bestätigt am 2026-12-04.

- **A. Bestehende Welt:** Neue Werte gelten nur für neu erzeugte Sektoren. Die Dev-Welt wird neu
  aufgesetzt wie bei den Forschungskosten, keine Datenmigration. Eine Migration, die unberührte
  Sektoren neu würfelt, lohnt erst mit echten Spielern.
- **B. Seltene Frachter in der Startwelt:** Bis jetzt dort nur `normal`. Jetzt auch `rare`
  und `very rare`, weil die Startwelt sonst die schlechteste Kyber-Lage hat.
- **C. Grundrohstoff-Gewichte in Feldern:** Ziel A verlangt etwa doppelt so viel Carbon und
  Titanium wie Hydrogenium, die Felder liefern alle drei gleich. Bleibt zunächst so und wird
  im Playtest beobachtet; Hydrogenium braucht auch der Warp-Antrieb.

## Nachjustierung nach der Sichtprüfung

Am 2026-12-04 auf der Karte: zu dicht, zu nah an den Stationen, zu viele große Asteroiden.

| Wert                             | Erster Schnitt                    | Nachjustiert                      |
| -------------------------------- | --------------------------------- | --------------------------------- |
| `FIELD_SIZE_WEIGHTS`             | 15 / 25 / 50 / 10                 | 15 / 40 / 35 / 10                 |
| `ASTEROIDS_PER_FIELD`            | 12                                | 15                                |
| `BACKGROUND_BY_FIELD_COUNT`      | 48 / 40 / 30                      | 60 / 50 / 38                      |
| `ASTEROID_MIN_DISTANCE`          | 140                               | 200                               |
| Wolken / Gürtel                  | 600–1.100 / 1.250–2.250 × 250–500 | 800–1.300 / 1.600–2.600 × 350–650 |
| neu `CLEARANCE_RADIUS` um Plätze | 650                               | 800                               |
| Platz vor dem Feldrand           | 100–400                           | 300–650                           |
| neu `SLOT_KYBER_MIN`             | eine Kyber-Ader                   | 10.000 Kyber                      |

Ergebnis über sechs Seeds: rund 100 Asteroiden pro Sektor (vorher 91), davon 40 % mittel und 17 %
groß; der nächste Asteroid liegt mindestens 800 vom Platz entfernt. Der faire Anteil pro Platz
liegt im Median bei 1,9–2,5 Mio. Über 50 Seeds hat `orions-frontier-v9-15` die beste Verteilung
(Median 2,49 Mio., schwächster Platz 1,96 Mio. und 113k Kyber)
(`compose.yaml`).

## Layout V11: Felder zwischen den Plätzen

Am 2026-12-04 nach der zweiten Sichtprüfung: Große Asteroiden lagen direkt im Scanner-Kreis, Bots
zu nah. Aus 14 simulierten Layouts gewählt (Sektor 6k, 8k, 10k; Large ab Scanner 3, 5 oder 7):

| Wert                       | Vorher                      | V11                                    |
| -------------------------- | --------------------------- | -------------------------------------- |
| Sektor                     | 6.000                       | 8.000                                  |
| Plätze                     | 6–8, nah an Feldern         | 6–9 (meist 7–8), zuerst gesetzt        |
| Abstand der Plätze         | 1.300                       | 2.200, auch über die Sektorgrenze      |
| Felder × Asteroiden        | 3–5 × 15                    | 6–8 × 18, zwischen den Plätzen         |
| Hintergrund                | 60 / 50 / 38                | 107 / 89 / 68                          |
| Feldgröße nach Abstand     | überall 15 / 40 / 35 / 10   | unter 1.600 ohne groß, ab 2.400 massiv |
| Large / Massive            | 400–600k / 1,0–1,6 M        | 0,9–1,3 M / 2,2–3,5 M                  |
| Ecken-Felder               | Radius 800, 6–10, 30 % groß | Radius 1.100, 10–14, 10 % groß         |
| Seltenes pro Platz (3.000) | 10k Kyber                   | 30k Kyber und 15k Astatine             |

Ergebnis über sechs Seeds: kein großer Asteroid im Umkreis von 1.500, etwa 2 bis 2.000 und 5–6
bis 3.000; nächster Nachbar mindestens 2.200 (vorher 1.300). Fairer Anteil pro Platz im Median
2,3–3,0 Mio., schwächster Platz 0,9–1,4 Mio.; Seltenes 8–11 % des Vorrats. Large ab Scanner 5
und Massive ab 7 wurden verworfen: Die Plätze müssten über 5.000 auseinander liegen, sonst bekommt
der schwächste Platz fast nichts.

Über 50 Seeds hat `orions-frontier-v10-20` den stärksten schwächsten Platz (Median 4,3 Mio.,
schwächster Platz 2,47 Mio. und 103k Kyber).

## Größenleiter, Ziel A neu und Kosten

Am 2026-12-04: Large mit über 1 Mio. neben Medium mit 16.000 war ein Sprung von ×67; Miner blieben
wochenlang an einem Asteroiden, und auf der Karte waren Large und Massive kaum zu erkennen.

- **Ziel A neu:** Gebäude und Verteidigung 12, Forschung Tier 1–3, ohne die halbe Tier 4. Tier 4
  und mehr kommen aus Kolonien und neuen Sektoren.
- **Kosten:** Wachstum der Gebäude −0,025 pro Stufe (Core 1,575, Shipyard, Scanner und Labor
  1,475, Hangar 1,525, Warehouse 1,425), Verteidigung −0,02 (1,34–1,38), Werte-Forschung in Tier
  1–3 ×1,8 statt ×2 pro Stufe. Stufe 1–8 bleibt fast gleich (−9 %), Bauzeiten und seltene
  Rohstoffe bleiben unverändert.

  |         | Gebäude 12 | Verteidigung 12 | Forschung T1–3 | Ziel A     | Kyber |
  | ------- | ---------- | --------------- | -------------- | ---------- | ----- |
  | vorher  | 916k       | 124k            | 521k           | 1,56 M     | 41k   |
  | **neu** | 795k       | 110k            | 423k           | **1,33 M** | 41k   |

- **Größenleiter:** Large 200.000–300.000, Massive 500.000–800.000 (vorher 0,9–1,3 M und
  2,2–3,5 M). 22 statt 18 Asteroiden pro Feld, in den äußeren Ringen mehr Large (65 % bzw. 85 %).
- **Massive stehen allein:** nicht mehr in Feldern, sondern 3–4 Versuche pro Sektor mit 1.800
  Abstand zu Plätzen, 2.400 zu anderen Massiven und 600 Freiraum; meist 1–2 pro Sektor.
- **Karte:** Radius Large 48 statt 36, Massive 96 statt 56 mit eigenem Schein, im Überblick heller.

Ergebnis über 50 Seeds: etwa 24 Large und 1–2 Massive pro Sektor; fairer Anteil pro Platz im
Median 1,26 Mio. (95 % von Ziel A), Kyber 50–75k.

**Nach der Sichtprüfung mit Testkonto:** Hintergrund halbiert (54 / 45 / 34), damit die Felder
zwischen den Plätzen als Felder lesbar sind; Plätze an zufälligen Punkten statt dicht gepackt (sah
wie ein Raster aus), dafür 6–8 statt 6–9 pro Sektor, meist 6–7; die Startplatzwahl zeigt Large und
Massive größer. Über 50 Seeds liegt der faire Anteil pro Platz jetzt im Median bei 1,33 Mio.
(Ziel A). `orions-frontier-v12-43` hat den stärksten schwächsten Platz mit genug Seltenem (Median
1,64 Mio., schwächster Platz 1,05 Mio. und 41k Kyber); Dev läuft auf diesem Seed (`compose.yaml`).

## Nicht in diesem Plan

- **Transport zwischen eigenen Stationen (Option 3):** eigener Plan direkt danach. Kolonien sind
  die Außenposten; es fehlt nur der Frachtflug, der ihren Bestand zur Hauptstation bringt.
- Kosten von Forschung Tier 5 und Großkampfschiffen: liegen jenseits von Ziel A.
- Nachschub durch Meteoritenschauer: Backlog 7.
