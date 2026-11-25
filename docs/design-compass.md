# Design-Kompass

Status: Richtungsentscheidung, Grundlage für Balancing und neue Systeme.

## Vision

Die Stämme im All: Spieler breiten sich mit mehreren Stationen aus, beuten Asteroiden aus, halten
Gebiet und vernichten gegnerische Stationen. Die Live-Karte zeigt die Wirtschaft und den Krieg wie
eine Fabrik, der man gern zusieht.

## Drei Säulen

1. **Territorium und Vernichtung (Stämme).** PvP ist Kern. Stationen werden nicht übernommen,
   sondern vernichtet. Wer nur eine Station hat, kann raus sein. Expansion ist Überlebensstrategie.
2. **Der Fabrik zusehen (Factorio, Dyson Sphere Program).** Aufträge laufen automatisch und sichtbar.
   Es gibt immer einen nächsten sinnvollen Schritt.
3. **Jeder Spielstil zählt (Pennergame).** Reinschauen alle 10 Minuten, alle paar Stunden oder einmal
   am Abend muss jeweils funktionieren. Aktive Spieler gewinnen durch Kampf und Entscheidungen, nicht
   durch Klickfleiß.

## Kernloop

Erkunden → Asteroid wählen → Miner zuweisen → Ressourcen fließen → Station ausbauen → neue Station
gründen → Felder und Stationen verteidigen oder angreifen → Rangliste.

Belohnungskette aus Spielersicht: Kampf gewinnen und Gebiet halten → Station wächst → Rang steigt.

## Regeln für Aktionen

Jede Spieleraktion braucht:

- **eine Entscheidung:** mindestens zwei sinnvolle Optionen (nah und sicher gegen fern und reich);
- **ein sichtbares Ergebnis:** auf Karte, Station oder Rangliste;
- **einen spürbaren Ertrag:** eine Lieferung muss relativ zum nächsten Ziel zählen.

Mehr Miner zum selben Ziel zu schicken ist keine Entscheidung, sondern Ausführung.

## Session-Takt

| Spielstil      | Reinschauen   | Womit er vorankommt                                          |
| -------------- | ------------- | ------------------------------------------------------------ |
| Aktiv          | alle 10–30min | Kämpfe, Raids, schnelles Umplanen, kurze Ausbauten           |
| Gelegentlich   | alle 2–4h     | neue Aufträge bei erschöpften Asteroiden, mittlere Ausbauten |
| Abends/Morgens | 1–2× täglich  | Lager reicht über Nacht, lange Ausbauten, Verteidigung steht |

Hebel: Die Lagerkapazität (Warehouse) bestimmt, wie lange man ohne Verlust weg sein kann. Damit wählt
der Spieler seinen Takt selbst, ähnlich wie bei Pennergames Sammeldauer.

## Zahlenziele

Zielwerte, an denen sich das Balancing misst (für die Startphase, per Playtest zu prüfen):

- Ein Rundlauf eines Start-Miners deckt etwa 15–30 % des nächsten Kern-Upgrades.
- Mit der Startflotte ist das erste Kern-Upgrade nach etwa 10–15 Minuten bezahlbar.
- Ein Miner-Rundlauf dauert in der Startphase etwa 15 Minuten, passend zum aktiven Takt.
- Die zweite Station ist für einen gelegentlichen Spieler nach 1–2 Tagen erreichbar.
- Ein kleiner Asteroid trägt einen Start-Miner mindestens eine Nacht, ein großer eine Woche oder
  länger.

Stand: Eine Mole bringt 100 pro Rundlauf von etwa 13–18 Minuten im Startbereich (cargo 100,
miningRate 600/h, 10 Minuten Abbau). Kern Stufe 3 kostet 338 Carbon und 225 Titanium, eine Lieferung
deckt also etwa 18 %. Asteroidenvorräte wurden mit der Förderleistung verdreifacht, damit
Startbereich und Sektor ihre Laufzeit behalten. Vorher: 20 pro Rundlauf von etwa 8 Minuten, also
etwa 5 % eines Upgrades.

Lager: Die Warehouse-Kapazität wächst jetzt mit Faktor 1,3 pro Stufe ab 5.000 statt linear ab 1.500.
Vorher passte ab Stufe 11 das nächste Upgrade nicht mehr ins Lager, ein harter Softlock, und das
Lager war auf jeder Stufe nach etwa 2 Stunden voll. Jetzt reicht es auf Höhe der Flotte
mindestens 7–9 Stunden, auf hohen Stufen deutlich länger (Details in `docs/station-capacities.md`).

Playtest (2026-10-29, drei Seeds über 24 h und ein Seed über 72 h, je 16 Bots): Die Förderung hat
sich gegenüber der Baseline vom Juli etwa verdoppelt, der Lagerverlust fiel von 12 % auf unter 1 %
der abgebauten Menge. Die zweite Station gründen Bots nach 31–52 Stunden (Median 42), im Zielband.
Die dritte folgt aber im Median schon 12 Stunden später, weil die Hauptstation bis dahin stark
gewachsen ist. Neue Kolonien stabilisieren sich in 19–74 Minuten. Angriffe beginnen erst nach dem
24-Stunden-Schutz; im 72-h-Lauf gab es 57, davon 46 gewonnen.

## Entscheidungen

### Vernichtung einer Station

- Jede Station hat eine **Integrität** von 100. Bei 0 ist sie vernichtet.
- Nur ein **Bomber** senkt die Integrität. Er ist teuer und langsam und wirkt nur, wenn er den Kampf
  überlebt. Erst muss also die Verteidigung fallen.
- Überlebende Bomber senken die Integrität um 20–35 pro Welle (feste Formel, siehe
  [Spec](./station-destruction.md)), also braucht es mehrere Wellen.
- Die Integrität regeneriert langsam (Vorschlag +1 pro Stunde). Vernichtung braucht damit
  koordinierte Angriffe in einem Zeitfenster, und der Verteidiger hat Zeit zu reagieren.
- Übrig bleibt ein Trümmerfeld wie nach einem Kampf: Lagerbestand und ein Teil der verbauten
  Ressourcen.

### Asteroiden

- Asteroiden sind vorerst nur Ressourcenquellen, keine Claims.
- Mehrere Spieler können denselben Asteroiden abbauen. Der Wettbewerb ist das gemeinsame Leeren.
- Kampfschiffe fliegen nicht zu Asteroiden. Konflikt findet an Stationen statt.
- „Gebiet halten“ heißt damit: Stationen nah an reichen Feldern platzieren und verteidigen.

### Aktive Spieler

- Kein mechanischer Ertragsbonus fürs Aktivsein.
- Der Vorteil aktiver Spieler kommt allein daher, dass sie reagieren können: eingehende Angriffe
  sehen und verteidigen, Aufträge umplanen, Gegner mit vollem Lager angreifen.
- Dafür müssen eingehende Angriffe rechtzeitig sichtbar sein.

## Backlog

Die einzige Liste für offene Arbeit und Ideen. Abgeschlossenes steht in der Git-Historie, nicht
hier.

### Jetzt

1. **Rückmeldung und UX** nach [UI-Grundsätze](./ui-principles.md): Toasts für abgeschlossene
   Ereignisse (R9), Ranking mit eigenem Rang und Nachbarn ±3, Karte markiert die Zielstation eines
   eingehenden Angriffs.
2. **Kolonie und Expedition überarbeiten** nach der [Spec](./sector-expansion.md): ein Sektortyp
   mit Stationsplätzen, Startplatzwahl für Neuspieler, Voyager-Drohne und Kolonieschiff.
3. **Neuer Playtest** (`npm run playtest:baseline`, 72 h), danach die Bot-Befunde angehen. Offen
   aus der Baseline vom 2026-10-31:
   - Bots geben das Kolonieziel beim Sparen auf; der Bonus fürs aktive Ziel verfällt nach 30
     Minuten ohne Fortschritt (`COMMITMENT_FADE_MS`), Sparen dauert fast einen Tag.
   - Warlords scheitern meist an `insufficient_fleet_or_reserve`.
   - Einzelne Bots wechseln 7–27 Mal pro Stunde das Ziel (`goal_churn`); ein Bot hing 7,5 h am
     selben Forschungsziel (`long_blocked_goal`).
   - Bots bauen keine Bomber, sie nehmen nur vorhandene mit.

### Danach

4. **Admin-Ansicht für Bots:** wo sie stehen, was sie verfolgen, was sie geschafft haben.
5. **Erster Deploy** nach `deploy/README.md`.

### Später, nur bei nachgewiesenem Bedarf

- Logistik zwischen eigenen Stationen (DSP-Gefühl), sobald mehrere Stationen Alltag sind.
- Hydrogenium-Verbrauch für Aufträge oder Entfernung.
- Weitere Ressourcen, Gebäude oder Schiffsklassen, bevor der Grundtakt sitzt.
- Stationsbild: Landepads, Solar- und Radiatorflügel, Verkehr je Schiffsklasse.
- Handel, Betriebskosten, Diplomatie, Asteroiden-Nachschub.
- Radar: Tarnung, Allianz-Radar, Radarlog (siehe `docs/scanner-visibility.md`).
