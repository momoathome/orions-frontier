# Spec: Anfängermissionen

Status: Entwurf, Entscheidungen vom 2026-12-01. Backlog-Punkt 4 im
[Design-Kompass](./design-compass.md#backlog).

## Ziel

Eine freiwillige, geführte Kette bis zur zweiten Station. Sie erklärt jeden Schritt am echten
Spiel, zeigt auf das richtige Panel und bezahlt mit ihrer Belohnung den nächsten Schritt. Sie
blockiert nie und lässt sich ausblenden.

## Entscheidungen

- **Nur für Menschen.** Bots holen keine Belohnungen ab. Bots kennen das Spiel; der kleine
  Vorsprung für Menschen ist gewollt.
- **Eine Mole als Belohnung** am Ende von Kapitel 1 ist in Ordnung.
- **Verteilen statt stapeln kommt früh:** Schon mit der zweiten Mole (Mission 5) lernt der
  Spieler, dass je ein Miner auf Carbon, Titanium und Hydrogenium mehr bringt als drei Miner auf
  demselben Asteroiden.

## Missionen

Drei Kapitel, zwölf Missionen, ungefähr die ersten 1–2 Tage.

**Kapitel 1: Inbetriebnahme** (erste Stunde)

1. Eine Mole einem Asteroiden zuweisen.
2. Die erste Lieferung kommt an. Erklärt den Rundlauf auf der Karte.
3. Kern auf Stufe 3.
4. Lager auf Stufe 2. Erklärt: Das Lager bestimmt, wie lange man weg sein kann.
5. Eine zweite Mole bauen und auf einen Asteroiden mit **anderer** Primärressource schicken als
   die erste. Erfüllt, wenn zwei Miner Asteroiden mit verschiedenen Primärressourcen abbauen.
   Kapitel-Belohnung: eine Mole, mit dem Hinweis, sie auf die dritte Ressource zu schicken.

**Kapitel 2: Der erste Tag** (vor dem Ende des 24-Stunden-Schutzes)

6. Die erste Forschung starten (Extraction Algorithms, Tier 1, ohne Voraussetzung).
7. Scanner ausbauen: Mehr Reichweite zeigt mehr Asteroiden.
8. Verteidigung: Weapons 1 erforschen und den ersten Merlin bauen (Werft 2) oder eine
   Verteidigungsstufe. Daneben steht der Countdown bis zum Ende des Schutzes.
9. Einer Allianz beitreten oder eine gründen. Freiwillig, überspringbar.

**Kapitel 3: Ausbreiten** (Tag 2)

10. Long-Range Survey erforschen (braucht Ion Propulsion 1 und Sensor Arrays 1).
11. Eine Voyager-Drohne starten.
12. Colony Logistics erforschen, einen Settler bauen und die zweite Station gründen.

**Bonus, nur wenn passend:** Trümmer mit einem Collector bergen, sobald Trümmer in Reichweite
liegen. Nicht Teil der festen Kette.

## Belohnungen

- Ressourcen im Mix des nächsten Schritts, grob 50–100 % seiner Kosten: Kapitel 1 je etwa
  150–400, Kapitel 2 je etwa 1–2k, Kapitel 3 ein Teil der Settler-Kosten. Werte sind Platzhalter
  bis zum Playtest.
- Am Ende jedes Kapitels ein größerer Batzen und ein Logbuch-Eintrag, nach Kapitel 3 ein Titel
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
- Abholen nur für Nutzer ohne Bot-Controller.
- Neuer Service-Ordner `onboarding` (`missions` sind die Weltmissionen), über `station` und
  `missions` eingeordnet.
- Tests: Unit-Tests für die Bedingungen, ein Integrationstest für gleichzeitiges Abholen.

## Erster Schnitt

Kapitel 1 und 2 mit Ressourcen und Mole, Briefing-Karte mit Zeigen und Abholen. Kapitel 3, Titel
und eine Funkstimme der Station folgen danach. Die Abhol-Mechanik kann später die täglichen
Aufträge tragen.
