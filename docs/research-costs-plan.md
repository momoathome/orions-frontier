# Forschungskosten: Umsetzungsplan

Status: entschieden am 2026-12-01, umgesetzt in `packages/game-config/src/research.ts`. Die
Dev-DB wurde neu aufgesetzt, deshalb gibt es keine Datenmigration für bestehende Spielstände.

## Kostenformel

**Preis einer Stufe = Grundpreis des Tiers × Gewicht × Stufenfaktor.** Die Summe wird nach dem
Rohstoffprofil der Spalte verteilt. Seltene Rohstoffe kommen oben drauf.

**Grundpreis auf Level 1:** so viele Stunden Einkommen, wie ein Referenzspieler zum Tier-Ziel hat.

| Tier | Grundpreis | Kyber oben drauf | Astatine oben drauf |
| ---- | ---------- | ---------------- | ------------------- |
| 1    | 600        | –                | –                   |
| 2    | 2.400      | –                | –                   |
| 3    | 10.000     | –                | –                   |
| 4    | 56.000     | 10 %             | –                   |
| 5    | 224.000    | 10 %             | 5 %                 |

Tier 3 kostet kein Kyber mehr.

**Rohstoffprofile:** So wird die Summe auf die Grundrohstoffe verteilt.

| Spalte      | Carbon | Titanium | Hydrogenium |
| ----------- | ------ | -------- | ----------- |
| Mining      | 50 %   | 30 %     | 20 %        |
| Sensors     | 20 %   | 35 %     | 45 %        |
| Engineering | 45 %   | 40 %     | 15 %        |
| Military    | 25 %   | 50 %     | 25 %        |

**Gewichte innerhalb eines Tiers:**

| Gewicht | Forschungen                                                   |
| ------- | ------------------------------------------------------------- |
| 2       | Colony Logistics, Research Network                            |
| 1,5     | Parallel Construction, Parallel Shipyards                     |
| 1,25    | Warp Drive                                                    |
| 1       | alle Werte-Linien, Spectral, Deep Spectral, Long Range Survey |
| 0,75    | Auto Reroute, Signature Analysis, Autonomous Fleet            |
| 0,5     | Linked Alliance Scanner, Frontier Charter                     |

**Stufenfaktor:**

- Werte-Linien in Tier 1–3: ×2 pro Level, also L5 = 16 × L1.
- Werte-Linien in Tier 4–5 (Deep Core Drilling, Fleet Coordination, Siege Doctrine): ×1,41 pro
  Level, also L5 = 4 × L1.
- Nanite Assembly: ×1,3 pro Level, also L5 ≈ 2,9 × L1, bei 5 % statt 4 % pro Level. Jede Stufe
  bezahlt sich mit der Heimat und 2–4 Kolonien, die auf Stufe 15 ausgebaut werden (L1–L3 ab 1,8–3,0,
  L5 ab 5 Stationen). Auf der Heimatstation allein muss sie sich nicht lohnen.
- Parallel Construction und Parallel Shipyards: zwei Stufen, ×1 und ×4.
- Alle anderen Fähigkeiten haben genau eine Stufe.

## Ergebnis

In Klammern steht das Warehouse, in das der größte Einzelrohstoff passt. Der Lager-Check unten
prüft das.

| Forschung                   | Tier | L1            | L2          | L3      | L4          | L5            |
| --------------------------- | ---- | ------------- | ----------- | ------- | ----------- | ------------- |
| Werte-Linie Tier 1          | 1    | 600 (W1)      | 1.200       | 2.400   | 4.800       | 9.600 (W1)    |
| Werte-Linie Tier 2          | 2    | 2.400 (W1)    | 4.800       | 9.600   | 19.000 (W3) | 38.000 (W5)   |
| Parallel Shipyards          | 2    | 3.600 (W1)    | 14.400 (W3) |         |             |               |
| Spectral, Long Range Survey | 2    | 2.400 (W1)    |             |         |             |               |
| Linked Alliance Scanner     | 3    | 5.000 (W1)    |             |         |             |               |
| Auto Reroute, Signature     | 3    | 7.500 (W1)    |             |         |             |               |
| Colony Logistics            | 3    | 20.000 (W3)   |             |         |             |               |
| Parallel Construction       | 3    | 15.000 (W2)   | 60.000 (W6) |         |             |               |
| Research Network            | 3    | 20.000 (W3)   |             |         |             |               |
| Damage Control              | 3    | 10.000 (W2)   |             |         |             |               |
| Deep Core Drilling          | 4    | 56.000 (W6)   | 79.000      | 112.000 | 158.000     | 224.000 (W10) |
| Deep Spectral Analysis      | 4    | 56.000 (W6)   |             |         |             |               |
| Warp Drive                  | 4    | 70.000 (W6)   |             |         |             |               |
| Autonomous Fleet            | 5    | 168.000 (W9)  |             |         |             |               |
| Frontier Charter (L8: W14)  | 5    | 112.000 (W8)  | 158.000     | 224.000 | 317.000     | 448.000       |
| Nanite Assembly             | 5    | 224.000 (W10) | 291.000     | 379.000 | 492.000     | 640.000 (W13) |
| Fleet Coordination          | 4    | 56.000 (W6)   | 79.000      | 112.000 | 158.000     | 224.000 (W10) |
| Siege Doctrine              | 5    | 224.000 (W10) | 317.000     | 448.000 | 634.000     | 896.000 (W14) |
| Structural Reinforcement    | 4    | 56.000 (W6)   |             |         |             |               |
| Prefab Colonies             | 4    | 56.000 (W6)   |             |         |             |               |

## Stufen und Wirkung

- **Werte-Linien haben 5 statt 10 Level** und doppelte Wirkung pro Level. Das Maximum bleibt
  gleich, z. B. Weapons 5 × 10 % statt 10 × 5 %.
- **Colony Logistics** hat eine Stufe. Sie schaltet Kolonien und den Settler frei und erlaubt bis zu
  2 Kolonien.
- **Frontier Charter** ist eine Werte-Linie mit 8 Stufen (Gewicht 0,5, ×√2), jede Stufe gibt eine
  Kolonie mehr bis 10; Stufe 8 kostet 1.267.000 (W14). Sie verlangt Colony Logistics statt Colony Logistics 3.
- **Long Range Survey** schaltet Expeditionen frei. Ihre Zahl ist nicht mehr begrenzt, es gibt kein
  Upgrade dafür.
- **Warp Drive** wird Tier 4 (Labor 8). Die Voraussetzung Ion Propulsion 4 wird 2.
- **Research Network** wird Tier 3 (Gewicht 2, Construction Robotics 3, Labor 6).
- **Parallel Shipyards** (Engineering T2, zwei Stufen, Shipyard 5 bzw. 10) gibt je einen
  Produktions-Slot. Die Shipyard selbst gibt keine Slots mehr.
- **Hardened Storage** (Extraction T2, Werte-Linie, Warehouse 3): +20 % Lager und geschützter
  Bestand pro Stufe.
- **Military:** Damage Control (T3, Shields 2) senkt Integritätsschaden um 40 %; Fleet Coordination
  wird T4; Siege Doctrine (T5, Weapons 4, Damage Control) +10 % Bomberschaden pro Stufe.
- **Structural Reinforcement** (Military T4, Damage Control): maximale Integrität 125. Siege 5
  braucht wieder 3 Wellen statt 2, ohne Forschung 4 statt 3; Siege 1 und Siege 5 gegen Damage
  Control je eine Welle mehr. 125 passt in die groben 25er-Stufen, die Fremde sehen.
- **Prefab Colonies** (Engineering T4, Colony Logistics und Construction Robotics 3): neue
  Kolonien starten mit allen Gebäuden auf Stufe 5. Das spart rund 30.000 pro Kolonie und lohnt sich
  ab der zweiten. Vorgebaute Stufen zählen bei einer Vernichtung zu den Trümmern (known-limit).

## Voraussetzungen

Regel: neues Level = ⌈altes Level / 2⌉. Das gilt für alle Voraussetzungen auf Werte-Linien in
Forschung, Schiffen (`spacecrafts.ts`) und Verteidigung (`defense.ts`).

| Was                    | Heute                                                 | Neu         |
| ---------------------- | ----------------------------------------------------- | ----------- |
| Deep Core Drilling     | Extraction Algorithms 6                               | 3           |
| Deep Spectral Analysis | Sensor Arrays 6                                       | 3           |
| Nanite Assembly        | Construction Robotics 8                               | 4           |
| Fleet Coordination     | Weapons 6, Armor 6 (Shields 4)                        | 3, 3 (2)    |
| Nova                   | Armor 6 (Shields 4)                                   | 3 (2)       |
| Horus                  | Weapons 8, Armor 8, Shields 5                         | 4, 4, 3     |
| Reaper                 | Weapons 10, Armor 10, Shields 8 (Fabrication Lines 6) | 5, 5, 4 (3) |
| Reclaimer              | Cargo Compression 6                                   | 3           |
| Warp Drive             | Ion Propulsion 4                                      | 2           |

Manche Stufen fallen dabei zusammen. Das ist akzeptiert:

- Merlin und Comet brauchen beide Weapons 1.
- Guardian Cannon und Javelin brauchen beide Weapons 2.

**Spectral Analysis verlangt Scanner 5** statt 3.

## Dauer

- **Dauer = Grundminuten × 1,5^(Level−1) × (1 − 4 % × (Labor−1)).** Heute zieht jede Laborstufe
  2 % ab.
- **Grundminuten** pro Tier: 10 / 30 / 180 / 580 / 1.400. Mehrstufige Forschungen starten in Tier 2,
  4 und 5 bei 20 / 360 / 720.
- Beim Labor, das ein Tier öffnet, dauert Level 1 damit 10 min, 28 min, 2,5 h, 7 h und 14 h;
  mehrstufig 18 min, 4,3 h und 7,2 h.

## Scanner und Kyber

- **Scanner-Reichweite:** `1000 + min(L−1, 4) × 500 + max(L−5, 0) × 200`. Heute steigt sie nur bis
  Stufe 4 um 500 pro Stufe. Damit ist die Reichweite ab Scanner 5 um 300 größer, für alle
  Sichtregeln und für die Allianz-Abdeckung. `docs/scanner-visibility.md` muss angepasst werden.
- **Kyber ab Gebäudestufe 6 statt 5:** In `unlocksAtLevel` wird 5 zu 6, bei Core, Hangar und
  Laboratory (`buildings.ts`) und bei der Guardian Cannon (`defense.ts`). `baseAmount` bleibt, damit
  kostet Stufe 6 so viel Kyber wie heute. Der Kommentar am Laboratory muss angepasst werden.
- Damit sehen 66 % der Startplätze beim Freischalten von Spectral Analysis ein Kyber-Feld. Heute
  sind es 26 %. Mit Scanner 7 und Sensor Arrays 3 sind es 100 %. Eine Spawn-Regel, die Kyber
  garantiert, ist nicht geplant.

## Tests anpassen

Diese Tests hängen an Werten, die sich ändern:

- **Forschungsbaum, Kosten, Dauern, Level:** `apps/api/test/unit/research-tree.test.ts`,
  `apps/api/test/integration/queue.behavior.test.ts`,
  `apps/api/test/integration/virtual-economy-time.behavior.test.ts`,
  `apps/api/test/integration/research-effects.behavior.test.ts`.
- **Werte-Linien auf 5 Level:** `apps/api/test/unit/goal-driven.test.ts`,
  `apps/api/test/unit/station-capacity.test.ts`, `apps/api/test/integration/bot.behavior.test.ts`.
- **Scanner-Kurve und Spectral ab Scanner 5:** `apps/api/test/unit/scanner-visibility.test.ts`,
  `apps/api/test/integration/scanner-visibility.behavior.test.ts`,
  `apps/api/test/integration/wrecks.behavior.test.ts`,
  `apps/api/test/integration/resource-search.behavior.test.ts`,
  `apps/api/test/integration/mining-preview-trips.api.test.ts`.
- **Kyber ab Gebäudestufe 6:** `apps/api/test/integration/building-effects.behavior.test.ts`,
  `apps/api/test/unit/station-integrity.test.ts`.
- **Kolonien (eine Stufe, 3 bzw. 10) und Expeditionen ohne Limit:**
  `apps/api/test/integration/world-mission.behavior.test.ts`,
  `apps/api/test/integration/station-destruction.behavior.test.ts`,
  `apps/api/test/integration/spawn-slots.api.test.ts`,
  `apps/api/test/integration/contract.api.test.ts`.
- **Warp in Tier 4:** `apps/api/test/integration/warp.behavior.test.ts`,
  `apps/api/test/integration/virtual-travel-time.behavior.test.ts`.
- **Playtest:** `apps/api/test/unit/playtest-softlocks.test.ts`,
  `apps/api/test/unit/playtest-aggregator.test.ts`,
  `apps/api/test/unit/playtest-collector.test.ts`.

Die Liste stammt aus einer Textsuche. `npm run verify` zeigt, ob weitere Tests betroffen sind.

**Ein neuer Check:** Jeder einzelne Rohstoff einer Forschungsrechnung passt in das Warehouse aus der
Tabelle oben.

## Danach

- **Bot-Ziele:** `services/bot/goals` auf fest eingetragene Level über 5 prüfen.
- **Playtest:** `npm run playtest` laufen lassen und eine neue Baseline anlegen. Die Ziele in
  Stunden seit Start:

  | Meilenstein               | Ziel      |
  | ------------------------- | --------- |
  | Erste Forschung           | ≤ 1 h     |
  | Spectral Analysis         | 6–12 h    |
  | Erstes Tier 3 (Kolonie)   | 30–48 h   |
  | Erstes Tier 4             | 120–200 h |
  | Erstes Tier 5             | 400–600 h |
  | Eine Werte-Linie auf Max. | ≈ 300 h   |

  Der Playtest prüft dabei auch die Flottenannahmen hinter den Grundpreisen für Tier 3–5.

- **Wenn Tier 5 zu teuer ist:** Die Tier-5-Linien wachsen ×1,3 statt ×1,41. Dann kostet L5 640.000
  und passt in W13.
