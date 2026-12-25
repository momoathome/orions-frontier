# Umsetzungsplan: Achievements

Status: vollständig gebaut am 2026-12-25. Teil von Backlog-Punkt 4 („Ruhm und
Individualität“) im [Design-Kompass](./design-compass.md#backlog). Übersicht und fünf Effekte zum
Ausprobieren: [Mockup](./mockups/achievements.html), im Browser öffnen.

## Ziel

Jeder Spieler hat immer ein nächstes Ziel vor Augen. Wer es erreicht, bekommt einen großen Moment: Das
Abzeichen fliegt aus der Bildschirmmitte auf ihn zu.

Es gibt 30 Reihen mit je fünf Stufen und 12 einmalige Feats, zusammen 162 Achievements. Alles zählt für
das ganze Konto, über alle Stationen, auch über den Verlust einer Station hinweg.

## Ausgangslage

- Fast jeder zählbare Vorgang ergibt schon ein Ereignis (`lib/completion-events.ts`), mit Mengen und
  Spieler.
- Das Logbuch taugt nicht als Quelle. Es wird erst nach dem Abschluss der Transaktion geschrieben, ein
  Absturz dazwischen verliert den Eintrag. Ein Zähler darf nichts verlieren.
- Der Signalweg zum Browser (`packages/shared/src/realtime.ts`) und erzeugte Töne samt Lautstärke
  (`features/notifications/sounds.ts`) sind da.
- Es gibt noch keinen öffentlichen Server, also auch keinen alten Fortschritt nachzutragen.

## Entscheidungen

| Frage                        | Entscheidung                                                  |
| ---------------------------- | ------------------------------------------------------------- |
| Welcher Effekt?              | Supernova für alle Stufen und Feats.                          |
| Bringen Achievements Boni?   | Nein, nur Ruhm, wie die Titel. Sonst werden sie zur Pflicht.  |
| Was zählt als geliefert?     | Nur, was im Lager ankommt. Verfallenes zählt nicht.           |
| Zählen Bots?                 | Ja, über denselben Weg. Sie bekommen nur keine Anzeige.       |
| Sehen andere den Stand?      | Zuerst nein. Später im Spielerprofil.                         |
| Achievements fürs Einloggen? | Nein, auch nicht für Nachrichten. Das erzeugt Druck und Spam. |

**Abweichung von den UI-Regeln:** [R9](./ui-principles.md) will Ergebnisse am Objekt zeigen statt als
Einblendung. Der Vollbildmoment bricht das bewusst. Er bleibt den Achievements vorbehalten.

## Der Katalog

Grobes Zeitziel: Stufe I am ersten Tag, II in der ersten Woche, III im ersten Monat, IV nach einem
Vierteljahr, V nach etwa einem Jahr. Grundlage für Abbau und Bau sind die Tageswerte aus dem
7-Tage-Test mit 32 Bots, etwa 4.000 Carbon, 2.200 Hydrogenium und 10 Gebäudestufen je Spieler. Die Werte
für Kämpfe sind geschätzt, denn die Bots kämpfen zu selten. Vor dem Start noch einmal prüfen.

### Mining

| Achievement        | Ziel                                       |     I |    II |    III |      IV |         V |
| ------------------ | ------------------------------------------ | ----: | ----: | -----: | ------: | --------: |
| **Black Gold**     | Deliver … Carbon to your stations          | 1.000 | 8.000 | 50.000 | 250.000 | 1.200.000 |
| **Hull Stock**     | Deliver … Titanium to your stations        | 1.000 | 8.000 | 50.000 | 250.000 | 1.200.000 |
| **Fuel Line**      | Deliver … Hydrogenium to your stations     |   500 | 4.000 | 25.000 | 125.000 |   600.000 |
| **Kyber Vein**     | Deliver … Kyber Crystal to your stations   |   100 |   800 |  5.000 |  25.000 |   120.000 |
| **Star Salt**      | Deliver … Astatine to your stations        |   150 | 1.200 |  8.000 |  40.000 |   200.000 |
| **Round Trip**     | Complete … mining deliveries               |    10 |   150 |  1.000 |   5.000 |    25.000 |
| **Picked Clean**   | Exhaust … asteroids                        |     1 |    10 |     75 |     350 |     1.500 |
| **Salvage Rights** | Salvage … resources from wrecks and debris |   500 | 4.000 | 25.000 | 125.000 |   600.000 |
| **Autopilot**      | Have … miners reassigned on their own      |     5 |    50 |    250 |   1.000 |     5.000 |

### Logistics

| Achievement      | Ziel                                   |     I |     II |    III |      IV |         V |
| ---------------- | -------------------------------------- | ----: | -----: | -----: | ------: | --------: |
| **Supply Lines** | Ship … resources between your stations | 1.000 | 10.000 | 75.000 | 400.000 | 2.000.000 |
| **Warp Speed**   | Finish … flights with the warp drive   |     1 |     25 |    200 |   1.000 |     5.000 |

### Construction

| Achievement       | Ziel                         |   I |  II | III |  IV |     V |
| ----------------- | ---------------------------- | --: | --: | --: | --: | ----: |
| **Foundation**    | Complete … building upgrades |  10 |  50 | 150 | 400 | 1.000 |
| **Reactor Heart** | Raise a Core to level …      |   3 |   6 |  10 |  15 |    20 |
| **Deep Vaults**   | Raise a Warehouse to level … |   3 |   6 |  10 |  15 |    20 |
| **Watchful Eye**  | Raise a Scanner to level …   |   3 |   6 |  10 |  15 |    20 |
| **Bulwark**       | Complete … defense upgrades  |   3 |  15 |  50 | 120 |   300 |

### Fleet

| Achievement        | Ziel                                    |   I |  II | III |    IV |     V |
| ------------------ | --------------------------------------- | --: | --: | --: | ----: | ----: |
| **Shipwright**     | Build … ships                           |   5 |  50 | 250 | 1.000 | 5.000 |
| **Drill Sergeant** | Build … miners                          |   3 |  15 |  50 |   150 |   500 |
| **Strike Wing**    | Build … warships                        |   5 |  50 | 250 | 1.000 | 5.000 |
| **Heavy Metal**    | Build … heavy warships, Horus or Reaper |   1 |   5 |  25 |    75 |   250 |

### Research

| Achievement      | Ziel                       |   I |  II | III |  IV |   V |
| ---------------- | -------------------------- | --: | --: | --: | --: | --: |
| **Curious Mind** | Complete … research levels |   1 |  10 |  30 |  60 |  98 |

### Exploration

| Achievement       | Ziel                   |   I |  II | III |  IV |   V |
| ----------------- | ---------------------- | --: | --: | --: | --: | --: |
| **Into the Dark** | Complete … expeditions |   1 |   5 |  20 |  60 | 200 |
| **New Horizons**  | Found … colonies       |   1 |   2 |   4 |   6 |   8 |

### Combat

| Achievement         | Ziel                                |   I |    II |    III |      IV |       V |
| ------------------- | ----------------------------------- | --: | ----: | -----: | ------: | ------: |
| **First Strike**    | Win … attacks                       |   1 |     5 |     25 |     100 |     400 |
| **Hold the Line**   | Repel … attacks on your stations    |   1 |     5 |     25 |     100 |     400 |
| **Scrap Maker**     | Destroy … enemy ships               |   5 |    50 |    400 |   2.500 |  15.000 |
| **Plunder**         | Bring home … looted resources       | 250 | 2.500 | 20.000 | 120.000 | 600.000 |
| **Untouched**       | Win … battles without losing a ship |   1 |     5 |     20 |      75 |     250 |
| **Station Breaker** | Destroy … enemy stations            |   1 |     3 |     10 |      25 |      75 |

### Alliance

| Achievement         | Ziel                           |   I |  II | III |  IV |   V |
| ------------------- | ------------------------------ | --: | --: | --: | --: | --: |
| **Comrade in Arms** | Send … fleets to defend allies |   1 |   5 |  20 |  75 | 250 |

### Feats, einmalig

| Achievement         | Ziel                                                |
| ------------------- | --------------------------------------------------- |
| **Full Spectrum**   | Deliver all five resources                          |
| **Briefed**         | Finish every briefing chapter                       |
| **Overflow**        | Lose 10,000 resources to a full storage             |
| **Lone Wolf**       | Win an attack with a single ship                    |
| **Wipeout**         | Lose a whole fleet of 5 or more ships in one attack |
| **Not Today**       | Survive an attack with under 10% integrity          |
| **Payback**         | Beat a player within a day of their attack on you   |
| **Phoenix**         | Found a new station after losing your last one      |
| **Fortress**        | Max out all four defenses of one station            |
| **Gatecrasher**     | Salvage an Ancient Gate                             |
| **Ark Raider**      | Salvage a Derelict Ark                              |
| **Sphere Splinter** | Salvage a Dyson Fragment                            |

**Feste Obergrenzen:** 98 ist die Summe aller Forschungsstufen, 20 die höchste Gebäudestufe, 8 die
höchste Zahl an Kolonien. Ein Test vergleicht diese Werte mit den Spielregeln, damit Stufe V nie
unerreichbar wird.

## Der Moment

Beim Freischalten läuft es so ab:

1. Der Server meldet ein neues Achievement. Die Seite lädt alle noch nicht gezeigten.
2. Die Karte wird dunkel, der Effekt läuft zwei bis dreieinhalb Sekunden.
3. Das Abzeichen kommt zur Ruhe, dazu Name, Stufe, Bedingung und „Continue“. Ein Klick überspringt den
   Effekt, ein zweiter schließt.

Gewählt ist die Supernova. Zur Wahl standen:

| Variante           | Wirkung                                       | Dauer bis zum Text |
| ------------------ | --------------------------------------------- | ------------------ |
| 1. Warp-Sprung     | schnell und direkt                            | 2,0 s              |
| 2. Supernova       | stärkste Explosion, Spannung durch die Stille | 2,5 s              |
| 3. Sternenschmiede | handwerklich, hartes Aufprallen               | 2,8 s              |
| 4. Kristallbruch   | Splitter fliegen am Spieler vorbei            | 2,7 s              |
| 5. Ancient Gate    | langsam und feierlich, passt zur Spielwelt    | 3,4 s              |

**Regeln, damit es nicht nervt:**

- Nach einer Abwesenheit läuft nur der Effekt der höchsten neuen Stufe. Darunter steht „and 4 more“ mit
  einem Link zur Übersicht. Springt eine Reihe über mehrere Stufen, zählt nur die höchste.
- Der Effekt wartet, bis der Tab sichtbar ist, kein Fenster offen ist und kein Kampf abgespielt wird.
- Als gezeigt gilt ein Achievement erst, wenn der Effekt beginnt. Wer vorher neu lädt, verpasst nichts.
- Teilchen, Licht und Klang wachsen mit der Stufe.
- Bei reduzierter Bewegung im Betriebssystem erscheint das Abzeichen ohne Flug, Blitz und Wackeln.
- Der Ton hat eine eigene Lautstärke unter Settings › Game, denn die der Benachrichtigungen ist nur
  sichtbar, wenn diese an sind. Bei null bleibt er aus. Ohne vorherige Eingabe erlaubt der
  Browser keinen Ton, dann läuft der Effekt stumm.

## Technik

### Zählen

| Tabelle             | Felder                                                     | Zweck                        |
| ------------------- | ---------------------------------------------------------- | ---------------------------- |
| `user_counters`     | Spieler, Schlüssel, Wert                                   | Summen und Höchststände      |
| `user_achievements` | Spieler, Achievement, Stufe, freigeschaltet am, gezeigt am | was erreicht und gezeigt ist |

Beide haben den Spieler im Primärschlüssel, die Migration ist `0045`. Ein Fremdschlüssel auf das Konto
fehlt absichtlich: Er würde beim Zählen die Kontozeile sperren, während die Abrechnung schon Stationen
hält, und könnte sich so mit einem Angriff gegenseitig blockieren. Das Löschen des Kontos räumt beide
Tabellen selbst auf.

Eine reine Funktion übersetzt Ereignisse in Zähleränderungen. `recordProgress` schreibt sie
**in derselben Transaktion**, die den Vorgang abrechnet, und trägt überschrittene Stufen ein. So zählt
jeder Vorgang genau einmal, auch bei Absturz oder zwei gleichzeitigen Prozessen.

- Aufrufstellen: Ankunft von Flügen, fertige Gebäude, Schiffe und Forschung, Missionen, neue Station,
  Kapitel der Einführung.
- Der Aufruf steht als letzter Schritt vor dem Abschluss und sortiert nach Spieler und Schlüssel. Sonst
  könnten sich zwei Transaktionen gegenseitig blockieren.
- Erst nach dem Abschluss geht das Signal `achievement_unlocked` an den Browser, dazu ein Eintrag ins
  Logbuch.

**Was den Ereignissen dafür fehlte und jetzt ergänzt ist:**

| Für                                  | Ergänzt                                                     |
| ------------------------------------ | ----------------------------------------------------------- |
| Salvage Rights, die drei Wrack-Feats | Art des Asteroiden in der Lieferung, abgebautes Großwrack   |
| Warp Speed                           | Ankunft eines Flugs mit Warp, der Flug kennt den Wert schon |
| Kampfreihen, Lone Wolf, Wipeout      | Flottengröße und ein Eintrag auch für den Verteidiger       |
| Comrade in Arms                      | Ankunft einer Flotte beim Verbündeten                       |
| Fortress, Payback, Phoenix           | je eine kleine Abfrage beim passenden Vorgang               |

**Nichts verraten:** Fortschritt darf nicht mehr zeigen als der Kampfbericht. Ein Angreifer ohne
Heimkehrer sieht heute die Zahl der zerstörten Schiffe, aber nicht die Typen. Scrap Maker zählt deshalb nur
die Zahl. Neue Kampfreihen müssen dieselbe Prüfung bestehen.

### Schnittstelle

- `GET /me/achievements`: Zählerstände, erreichte Stufen, noch nicht Gezeigtes. Nur für das eigene Konto.
- `POST /me/achievements/seen`: merkt sich Gezeigtes. Mehrfaches Senden ändert nichts.

### Aufteilung

| Ort                                        | Inhalt                                         |
| ------------------------------------------ | ---------------------------------------------- |
| `packages/game-config/src/achievements.ts` | der Katalog mit Schlüsseln, Zielen und Grenzen |
| `packages/shared`                          | Antwortformate und das neue Signal             |
| `apps/api/src/services/achievements`       | Zählen und Lesen, neues Modul auf Ebene 1      |
| `apps/frontend/src/features/achievements`  | Übersicht, Abzeichen, Warteschlange und Effekt |

Der Effekt wird erst geladen, wenn er gebraucht wird. Er zeichnet auf eine Fläche über der Karte und
braucht keine neue Bibliothek und keine Bilddateien. Der Code aus dem Mockup ist die Vorlage.

## Die Übersicht

Ein eigener Punkt in der oberen Leiste öffnet das Fenster:

- Gesamtstand, etwa „53 / 162“
- „Almost there“: die drei Reihen, die der nächsten Stufe am nächsten sind
- alle Reihen nach Kategorie, mit Abzeichen, Ziel, Balken und allen fünf Grenzen
- die Feats, von Anfang an lesbar
- Klick auf ein erreichtes Abzeichen spielt den Effekt noch einmal

## Reihenfolge

Alle drei Schritte sind umgesetzt. Offen ist nur der Testlauf für die Grenzen, siehe
[Bekannte Grenzen](#bekannte-grenzen).

### 1. Zählen und Übersicht

Tabellen, Zählfunktion, Schnittstelle und das Fenster für alles, was die Ereignisse heute schon hergeben:
Abbau, Transporte, Bau, Flotte, Forschung, Erkundung. Danach ist der Fortschritt sichtbar und richtig.

### 2. Der Moment

Der gewählte Effekt mit Ton, Warteschlange, Zusammenfassung nach Abwesenheit und reduzierter Bewegung.

### 3. Kampf, Allianz und Feats

Die fehlenden Angaben in den Ereignissen, dann die übrigen Reihen. Danach ein Testlauf, um die Grenzen zu
prüfen.

## Tests

- **Unit:** welches Ereignis welchen Zähler ändert. Stufen genau an der Grenze, Sprung über mehrere Stufen.
  Jede Reihe steigt, die festen Obergrenzen sind erreichbar.
- **Integration:** Zwei Prozesse rechnen denselben Flug ab, er zählt einmal. Bricht die Abrechnung ab, zählt
  nichts. Zwei Stationen zahlen auf dasselbe Konto ein. Fremder Fortschritt ist nicht lesbar. Konto löschen
  entfernt alles.
- **Frontend:** Die Warteschlange wartet auf den sichtbaren Tab und fasst mehrere zusammen.
- **Von Hand:** echte Freischaltung im laufenden Spiel, mehrere auf einmal, schmale Breite, reduzierte
  Bewegung. Noch offen: ein schwächerer Rechner.

## Bekannte Grenzen

- **Die Grenzen der Kampfreihen** sind geschätzt. Nach den ersten Wochen mit echten Spielern prüfen. Eine
  höhere Grenze nimmt niemandem eine erreichte Stufe.
- **Supply Lines** lässt sich durch Hin- und Herschicken füllen. Das kostet Flugzeit und bringt keinen
  Vorteil, also bleibt es zunächst so.
- **Kämpfe zwischen eigenen Zweitkonten** zählen. Sobald der Stand öffentlich wird, braucht das eine Regel.

## Nicht enthalten

Belohnungen, Anzeige für andere Spieler, Ranglisten nach Achievements, Meldungen außerhalb des Tabs,
Titel und Hall of Fame ([eigener Plan](./hall-of-fame-plan.md)).
