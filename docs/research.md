# Forschung

Forschung gilt für den ganzen Account und hat Stufen. Jede Spalte zahlt mit ihrem eigenen Mix aus
Carbon, Titanium und Hydrogenium, ab Tier 4 kommen Kyber und in Tier 5 Astatine dazu. Schiffe und Verteidigung werden nicht erforscht. Sie werden frei, sobald die
nötigen Forschungs- und Gebäudestufen erreicht sind. Alle Formeln stehen pur in
`@orions-frontier/game-config` (`research.ts`, `research-effects.ts`). API, Bots, Playtest und
Frontend verwenden dieselben Funktionen.

## Ablauf

- Es läuft eine Forschung gleichzeitig. Research Network gibt einen zweiten Slot.
- Beim Start wählt der Spieler die zahlende Station. Die Kosten gehen dort sofort ab.
- Laufende Forschung lässt sich abbrechen, solange sie noch nicht fällig ist. Die Kosten gehen voll
  an die zahlende Station zurück, begrenzt durch ihren Lagerplatz.
- Der Abschluss läuft über die gemeinsame Fälligkeitsabfrage. Er erhöht die Stufe genau einmal und
  sendet `research_completed` an den Account (Logbuch und WebSocket).
- Forschung bleibt bei Stationsverlust und Neustart erhalten.

Gespeichert wird in `user_research`: eine Zeile pro Account und Technologie, mit `level`, laufendem
`started_at`/`completes_at` und `paid_by_station_id`.

## Tiers, Kosten und Dauer

Herleitung und Zielzeiten: `docs/research-costs-plan.md`.

| Tier | Gate                         | Grundpreis | Seltene oben drauf   | Dauer Stufe 1 beim Gate-Labor (mehrstufig) |
| ---- | ---------------------------- | ---------- | -------------------- | ------------------------------------------ |
| 1    | Laboratory 1                 | 600        | –                    | 10 min                                     |
| 2    | Laboratory 3                 | 2.400      | –                    | 28 min (18 min)                            |
| 3    | Laboratory 5, Spectral       | 10.000     | –                    | 2,5 h                                      |
| 4    | Laboratory 8                 | 56.000     | 10 % Kyber           | 7 h (4,3 h)                                |
| 5    | Laboratory 11, Deep Spectral | 224.000    | 10 % Kyber, 5 % Ast. | 14 h (7,2 h)                               |

- **Kosten einer Stufe** = Grundpreis × Gewicht × Wachstum, verteilt nach dem Profil der Spalte:
  Extraction 50/30/20, Sensors 20/35/45, Engineering 45/40/15, Military 25/50/25 (C/Ti/H). Auf 10
  gerundet.
- **Gewicht** nach Wirkung: Colony Logistics und Research Network 2; Parallel Construction und
  Parallel Shipyards 1,5; Warp Drive 1,25; Autonomous Rerouting, Signature Analysis und Autonomous
  Mining Fleet 0,75; Linked Alliance Scanner und Frontier Charter 0,5; alle anderen 1.
- **Wachstum:** Werte-Linien in Tier 1–3 ×1,8 pro Stufe (seit dem Rohstoffplan, vorher ×2), in Tier 4–5 ×√2. Fähigkeiten haben eine
  Stufe; nur Parallel Construction und Parallel Shipyards haben zwei (×1, ×4).
- **Dauer:** Tier-Minuten (10 / 30 / 180 / 580 / 1.400) × 1,5 pro Stufe. Mehrstufige Forschungen
  starten in Tier 2, 4 und 5 kürzer: 20 / 360 / 720 Minuten.
- Das Laboratory deckelt jede Forschungsstufe auf seine eigene Stufe. Jede Stufe über 1 verkürzt
  die Forschung um 4 %.
- Lab-Gate, Lab-Deckel, Lab-Zeitbonus und Gebäudevoraussetzungen von Forschungen nutzen die höchste
  Stufe über alle Stationen. Unlocks von Schiffen und Verteidigung nutzen die bauende Station.
- `researchBlockers` liefert die Gründe, warum eine Stufe nicht startbar ist: Tier-Gate,
  Voraussetzung, Gebäude, Lab-Deckel, Maximalstufe. Die UI zeigt sie als Chips an.

## Baum

| Ast                    | T1                                 | T2                                   | T3                                                            | T4                                               | T5                      |
| ---------------------- | ---------------------------------- | ------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------ | ----------------------- |
| Extraction             | Extraction Algorithms, Cargo Comp. | Hardened Storage                     | Autonomous Rerouting, Smart Miners                            | Deep Core Drilling                               | Autonomous Mining Fleet |
| Navigation and Sensors | Ion Propulsion, Sensor Arrays      | Spectral Analysis, Long-Range Surv   | Signature Analysis, Colony Logistics, Linked Alliance Scanner | Deep Spectral Analysis, Warp Drive               | Frontier Charter        |
| Engineering            | Construction Robotics              | Fabrication Lines, Parallel Shipyard | Parallel Construction, Research Network                       | Prefab Colonies                                  | Nanite Assembly         |
| Military               | Weapons, Armor                     | Shields                              | Damage Control                                                | Fleet Coordination, Structural R., Capital Hulls | Siege Doctrine          |

Werte-Linien haben 5 Stufen. Die genauen Voraussetzungen und Maximalstufen stehen in
`researchDefinitions`.

## Wirkungen

| Forschung                | Wirkung pro Stufe                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| Extraction Algorithms    | +10 % Abbaurate                                                                              |
| Cargo Compression        | +10 % Laderaum (Mining, Salvage, Beute)                                                      |
| Deep Core Drilling       | +6 % Lieferung, der Asteroid verliert nur die abgebaute Menge                                |
| Ion Propulsion           | Flugdauer ÷ (1 + 0,1 × Stufe)                                                                |
| Sensor Arrays            | +10 % Scannerreichweite                                                                      |
| Weapons                  | +10 % Angriff eigener Schiffe, nicht der Stationsverteidigung                                |
| Armor                    | +10 % Verteidigung eigener Schiffe                                                           |
| Shields                  | +20 % Verteidigung der Station                                                               |
| Fleet Coordination       | +5 % Crew-Slots                                                                              |
| Damage Control           | −40 % Integritätsschaden an eigenen Stationen                                                |
| Siege Doctrine           | +10 % Integritätsschaden überlebender Bomber                                                 |
| Structural Reinforcement | Maximale Integrität 125 statt 100                                                            |
| Prefab Colonies          | Neue Kolonien starten mit allen Gebäuden auf Stufe 5                                         |
| Hardened Storage         | +20 % Lagerkapazität und geschützter Bestand                                                 |
| Construction Robotics    | −6 % Bauzeit von Gebäuden und Verteidigung, addiert zum Core-Bonus                           |
| Fabrication Lines        | −6 % Schiffsbauzeit, addiert zum Shipyard-Bonus                                              |
| Nanite Assembly          | −5 % Gebäudekosten                                                                           |
| Parallel Construction    | +1 Bau-Slot (Basis 1)                                                                        |
| Research Network         | +1 Forschungs-Slot                                                                           |
| Parallel Shipyards       | +1 Produktions-Slot der Werft (Basis 1; II mit Shipyard 10)                                  |
| Colony Logistics         | Kolonien und Settler (mit Shipyard 4), bis zu 2 Kolonien                                     |
| Frontier Charter         | +1 Kolonie pro Stufe, 8 Stufen bis 10 Kolonien                                               |
| Long-Range Survey        | Voyager-Drohnen möglich                                                                      |
| Spectral Analysis        | Kyber-Adern sichtbar und abbaubar                                                            |
| Deep Spectral Analysis   | Astatine-Adern sichtbar und abbaubar                                                         |
| Signature Analysis       | Zusammensetzung und Herkunft anrückender Flotten sichtbar                                    |
| Linked Alliance Scanner  | Allianz-Radar: Scannerabdeckung aller Mitglieder sichtbar                                    |
| Warp Drive               | Warp beim Abflug: halbe Flugzeit gegen Hydrogenium (siehe unten)                             |
| Autonomous Rerouting     | Miner fliegen bei leerem Asteroiden den nächsten passenden an                                |
| Smart Miners             | Miner lassen Adern liegen, deren Rohstoff im Lager voll ist; ist alles voll, kehren sie heim |
| Autonomous Mining Fl.    | Neue und freie Miner werden automatisch zugewiesen                                           |
| Capital Hulls            | I: Ares und Nova (Shipyard 8); II mit Labor 11: Horus (Shipyard 12) und Reaper (Shipyard 14) |

Bau- und Schiffsbauzeit sind auf höchstens 75 % Verkürzung begrenzt. Siege Doctrine und Damage
Control wirken auf den Wellenschaden nach seiner Obergrenze von 35 und werden multipliziert. `researchModifiers(levels)`
fasst alles zusammen; der Server liest die Stufen bei jeder Regelanwendung frisch aus der Datenbank.

## Warp Drive

- Normale Flüge bleiben kostenlos. Mit Warp Drive (Tier 4, Long-Range Survey und Ion Propulsion 3) bietet jeder Abflugdialog
  (Mining, Mission, Angriff, Support) Warp an: Flugzeit ÷ 2, multipliziert mit Ion Propulsion.
- Kosten: 3 Hydrogenium pro Crew-Platz und 1.000 Einheiten einer Strecke, aufgerundet
  (`warpCost`). Die Voyager-Drohne zählt als ein Crew-Platz. Bei 1 H brachte ein Hydrogenium im
  Mining 5–9 Ressourcen mehr, Warp lief dann praktisch immer.
- Der Dialog nennt beide Flugzeiten und die Kosten; beim Mining auch die Kosten pro Stunde.
  Fracht und Startkosten einer Mission zählen beim Prüfen des Vorrats mit.
- Angriffe und Mining-Zyklen zahlen Hin- und Rückflug beim Abflug in derselben Transaktion. Der
  Rückflug ist vorbezahlt und wird nicht erstattet, wenn Schiffe fallen. Missionen sind
  Einwegflüge. Support warpt nur den Hinweg, denn der Rückruf ist offen.
- Ab 15 Minuten einfacher Flugzeit hakt der Dialog Warp vor. Fehlt Hydrogenium, zeigt er einen
  Hinweis und der Flug geht ohne Warp. Eine Anfrage mit Warp ohne Forschung oder Treibstoff lehnt
  der Server ab.
- Ein Mining-Auftrag merkt sich die Wahl: Jeder Zyklus zahlt neu. Fehlt Hydrogenium, fliegt der
  Zyklus normal, das Logbuch meldet den Wechsel einmal, und Warp läuft wieder, sobald der Vorrat
  reicht. Umgeleitete und automatisch zugewiesene Miner sowie Bots warpen nicht.

## Sichtbarkeit von Kyber und Astatine

- Gefiltert wird pro Ader und serverseitig. Ein Asteroid ohne sichtbare Ader fehlt ganz, auch als
  unscannter Punkt. Die angezeigte Hauptressource ist die erste sichtbare Ader.
- Miner bauen nur sichtbare Adern ab. Ein Auftrag endet, wenn die sichtbaren Adern leer sind. Der
  Asteroid wird erst gelöscht, wenn alle Adern leer sind.
- Lager, Beute, Trümmer und Wracks werden nicht gefiltert: Salvager sehen und bergen jede Ader.

## Slots und Limits

- **Bau-Slots:** Gebäude und Verteidigung einer Station teilen sich die Slots. Laufende Upgrades
  lassen sich vor Fälligkeit mit voller Rückerstattung abbrechen.
- **Werft:** eine Bauschlange pro Station. Produktions-Slots (1 + Parallel Shipyards) bauen
  parallel; ein Auftrag läuft in dem Slot, der zuerst frei wird, seine Schiffe nacheinander. Die
  Shipyard schaltet nur Schiffsklassen frei und verkürzt die Bauzeit. Jeder Auftrag lässt sich einzeln
  abbrechen; spätere Aufträge rücken um die frei gewordene Zeit vor.

## Warteschlangen

- Gebäude und Verteidigung haben eine Queue pro Station, Forschung eine pro Account. Höchstens
  10 wartende Einträge je Queue, ebenso 10 Werftaufträge.
- Bezahlt wird beim Einreihen. Bezahlte Rohstoffe sind vor Beute sicher. Die Erstattung entspricht
  genau dem gezahlten Betrag, begrenzt durch freien Lagerplatz.
- Dieselbe Stufe kann mehrfach hintereinander eingereiht werden (Core 3 → 4 → 5). Eingereihte
  Stufen zählen als erfüllte Voraussetzung nur innerhalb derselben Queue.
- Ein Eintrag startet, sobald ein Slot frei wird, auch offline zum Zeitpunkt des Freiwerdens. Die
  Bauzeit wird beim Start berechnet.
- Entfernen oder Abbrechen prüft die Kette neu: Einträge, die auf der entfernten Stufe aufbauten
  (Core 4 entfernt → Core 5 und 6), fallen mit voller Erstattung mit heraus.
- Kann ein Eintrag beim Start nicht beginnen, fällt er mit Erstattung heraus und das Logbuch nennt
  ihn. Keine Umsortierung. Bots nutzen keine Queue.
- **Stationen:** Limit = 1 + 2 mit Colony Logistics + 1 pro Frontier-Charter-Stufe (bis 8).
  Kolonisierungen im Flug zählen mit.
- **Expeditionen:** Voyager-Drohnen brauchen Long-Range Survey, ihre Zahl ist nicht begrenzt.

## Bots

Bots nutzen denselben Dienst und dieselben Blocker. Der Research-Goal bevorzugt Forschungen, die ein
gewünschtes Schiff (Titan, Collector, erster Jäger) oder die nächste Expansion freischalten, und
baut das Laboratory oder ein anderes Gebäude aus, wenn nur eine Gebäudestufe fehlt.
