# Spec: Anfängermissionen

Status: Entwurf, Entscheidungen vom 2026-12-01. Backlog-Punkt 4 im
[Design-Kompass](./design-compass.md#backlog).

## Ziel

Eine freiwillige, geführte Kette bis zur zweiten Station. Sie erklärt jeden Schritt am echten
Spiel, zeigt auf das richtige Panel und bezahlt mit ihrer Belohnung den nächsten Schritt. Sie
blockiert nie und lässt sich ausblenden.

## Entscheidungen

- **Auch für Bots.** Neue Stationen starten mit einer Mole; die Belohnungen gehören zum Start.
  Bots holen erledigte Missionen in ihrem Entscheidungs-Tick über denselben Service ab.
- **Eine Mole als Belohnung** am Ende von Kapitel 1 ist in Ordnung.
- **Verteilen statt stapeln kommt früh:** Schon mit der zweiten Mole (Mission 4) lernt der
  Spieler, dass je ein Miner auf Carbon, Titanium und Hydrogenium mehr bringt als drei Miner auf
  demselben Asteroiden.
- **Kein Kern-Schritt:** Der Kern beschleunigt nur den Bau; das Lager ist der wichtigere erste
  Ausbau.
- **Die zweite Station ist freiwillig:** Die Kette endet mit Colony Logistics. Ob und wo der Spieler
  gründet, entscheidet er selbst.
- **Angriffe und Bergung** sind nicht Teil der Kette. Kapitel 1 legt mit Weapons, Merlin und dem
  Defense-Reiter die Grundlage; der Rest erklärt sich, wenn es passiert.

## Missionen

Zwei Kapitel, dreizehn Missionen, ungefähr die ersten 1–2 Tage.

**Kapitel 1: Inbetriebnahme** (erste Stunden, vor dem Ende des 24-Stunden-Schutzes)

1. Eine Mole einem Asteroiden zuweisen.
2. Die erste Lieferung kommt an. Erklärt den Rundlauf auf der Karte.
3. Lager auf Stufe 2. Erklärt: Das Lager bestimmt, wie lange man weg sein kann, und schützt einen
   Teil der Ressourcen vor Plünderung.
4. Eine zweite Mole bauen und auf einen Asteroiden mit **anderer** Primärressource schicken als
   die erste. Erfüllt, wenn zwei Miner Asteroiden mit verschiedenen Primärressourcen abbauen.
   Belohnung: eine Mole, mit dem Hinweis, sie auf die dritte Ressource zu schicken. Bis hier etwa
   30–60 Minuten.
5. Die erste Forschung starten: Extraction Algorithms (Tier 1, braucht nur Labor 1).
6. Werft auf Stufe 2. Erklärt: Höhere Werftstufen schalten neue Schiffsklassen frei. Auf Stufe 2
   kommen der Merlin (braucht zusätzlich Weapons Technology 1) und der Collector (braucht zusätzlich Cargo
   Compression 1) dazu.
7. Scanner auf Stufe 3. Erklärt: Mehr Reichweite zeigt mehr Asteroiden und Wracks und sieht
   Angreifer früher.
8. Verteidigung: Weapons Technology 1 erforschen und den ersten Merlin bauen. Daneben steht der Countdown bis
   zum Ende des Schutzes und ein Verweis auf den Defense-Reiter.

**Kapitel 2: Ausbreiten** (Tag 1–2)

9. Einer Allianz beitreten oder eine gründen. Freiwillig und ohne Belohnung, sonst ließe sie sich
   durch Gründen und Auflösen abgreifen. **Überspringen** schließt sie ab; Bots überspringen sie so,
   solange sie keiner Allianz angehören.
10. Spectral Analysis erforschen (braucht Sensor Arrays 1, Scanner 5, Labor 3). Öffnet Tier 3 der
    Forschung.
11. Long-Range Survey erforschen (braucht Ion Propulsion 1, Sensor Arrays 1, Labor 3).
12. Eine Voyager-Drohne in einen unbekannten Sektor schicken.
13. Colony Logistics erforschen (braucht Long-Range Survey, Ion Propulsion 2, Spectral Analysis,
    Labor 5, Kern 5). Danach zeigt die Karte freie Plätze; gründen ist freiwillig.

Die Voraussetzungen, die keine eigene Mission sind (Sensor Arrays, Ion Propulsion, Labor 3 und 5,
Kern 5, Scanner 5), zeigt die Briefing-Karte als Unterpunkte mit Häkchen. **Zeigen** öffnet den
ersten offenen davon.

**Bonus, nur wenn passend:** Trümmer mit einem Collector bergen, sobald Trümmer in Reichweite
liegen. Nicht Teil der festen Kette.

## Belohnungen

- Ressourcen im Mix des nächsten Schritts, grob 50–100 % seiner Kosten: Kapitel 1 je etwa
  150–1k, Kapitel 2 je etwa 2–10k. Werte sind Platzhalter
  bis zum Playtest.
- Am Ende jedes Kapitels ein größerer Batzen und ein Logbuch-Eintrag, nach Kapitel 2 ein Titel
  (Brücke zu „Ruhm und Individualität“).
- Keine Premiumwährung, keine Speedups.
- Leitplanke: Die zweite Station darf dadurch nicht unter etwa einen Tag rutschen.

## UI

- **Briefing-Karte** in der Übersicht: aktuelle Mission in ein bis zwei Sätzen mit dem Warum,
  Fortschritt, Belohnung als `CostList` und ein Knopf **Zeigen**, der das passende Panel öffnet
  oder die Karte auf das Ziel zentriert.
- **Abholen**, sobald erfüllt. Die Ressourcen fliegen sichtbar in die Ressourcenleiste, kein
  Toast. Bei vollem Lager warnt der Knopf, statt die Belohnung zu kappen.
- **Kapitelübersicht** als kleines Modal mit Häkchen.
- **Ausblenden** für Veteranen; nichts wird erzwungen.

## Technik

- Missionen als Daten in `game-config`: key, Kapitel, Bedingung, Belohnung. Die Bedingung ist eine
  reine Funktion über den Spielzustand (Gebäude, Forschung, Schiffe, Aufträge, Stationen).
- Fortschritt wird beim Lesen aus dem Zustand abgeleitet, nicht über Ereignisse in jedem Service.
  Nur „erste Lieferung“ braucht Historie; dafür reichen die vorhandenen Lieferungen.
- Tabelle `user_onboarding(user_id, mission_key, claimed_at)` mit Primärschlüssel (user, key).
  Abholen prüft in einer Transaktion die Bedingung, schreibt die Zeile und bucht die Belohnung; so
  wird jede Mission höchstens einmal ausgezahlt.
- Bots holen im Entscheidungs-Tick ab, ohne Entscheidungsslot zu verbrauchen.
- Neuer Service-Ordner `onboarding` (`missions` sind die Weltmissionen), über `station` und
  `missions` eingeordnet.
- Tests: Unit-Tests für die Bedingungen, ein Integrationstest für gleichzeitiges Abholen.

## Erster Schnitt

Kapitel 1 und 2 mit Ressourcen und Mole, Briefing-Karte mit Zeigen und Abholen. Titel und eine
Funkstimme der Station folgen danach. Die Abhol-Mechanik kann später die täglichen
Aufträge tragen.
