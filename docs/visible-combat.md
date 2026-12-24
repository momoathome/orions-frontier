# Konzept: Kampf sichtbar machen

Status: Umgesetzt, alle Scheiben. Konzept und Entscheidungen vom 2026-12-24. Backlog-Punkt 8 im
[Design-Kompass](./design-compass.md#backlog).

## Ziel

Wenn eine Flotte an einer Station ankommt, sieht man auf der Karte einen Kampf statt nur einer
Zeile im Logbuch. Je näher man heranzoomt, desto mehr erkennt man: erst dass gekämpft wird, dann wer
im Vorteil ist, dann welche Schiffe kämpfen.

## Ausgangslage

- **Ein Kampf hat keine Dauer.** Der Server entscheidet ihn bei Ankunft in einem Schritt: stärkere
  Seite gewinnt, Verlierer verliert alles, Gewinner anteilig. Die Überlebenden fliegen sofort zurück.
- **Der Kampfbericht enthält schon fast alles:** entsandte Flotte, angedockte Schiffe, Verluste je
  Schiffstyp auf beiden Seiten, Beute, Integritätsschaden, Vernichtung, Ankunftszeit.
- **Die Karte zeichnet Flotten schon als Keile** aus Pfeilspitzen, getrennt nach leichten und
  Großkampfschiffen.
- **Kämpfe sind selten.** In den Playtests startet jeder Bot etwa einen Angriff pro Tag. Wer nur
  zufällig hinschaut, sieht fast nie einen.

## Grundentscheidung: Wiedergabe statt Simulation

Die Szene spielt den fertigen Bericht nach, je nach Flottengröße 30 bis 90 Sekunden lang
([Dauer](#dauer)), beginnend mit der Ankunftszeit.
Sie ändert nichts am Ergebnis und rechnet nichts neu. Gleicher Bericht, gleiche Szene: Der Zufall
für Bewegungen kommt aus der Kampf-ID.

- **Live:** Wer die Karte offen hat, sieht den Kampf zur Ankunftszeit.
- **Nochmal ansehen:** Im Kampfbericht startet **Watch battle** dieselbe Szene an der Station. Ohne
  diesen Knopf hätten Abendspieler nichts davon, deshalb gehört er in den ersten Schnitt.
- **Rückflug:** Die Überlebenden sind laut Server schon unterwegs. Der Keil des Rückflugs wird
  während der Szene ausgeblendet und erscheint danach an seiner echten Position.

Echte Kampfdauer mit Eingreifen wäre eine neue Spielregel mit Folgen für Balance, Sperren und
Offline-Spieler. Das ist hier ausdrücklich nicht gemeint.

## Zoomstufen

Vier Stufen, die weich überblenden, wie es die Asteroiden heute schon tun. Die Karte zoomt von 0,06 bis 4.

| Stufe         | Zoom       | Was man sieht                                                                     | Frage, die sie beantwortet |
| ------------- | ---------- | --------------------------------------------------------------------------------- | -------------------------- |
| 0 Symbol      | unter 0,15 | Zwei Pfeilspitzen gegeneinander, pulsierend, immer gleich groß auf dem Schirm     | Wo wird gekämpft?          |
| 1 Fronten     | 0,15–0,8   | Zwei Schwärme aus Pfeilspitzen, Schusslinien, Explosionen, eine Seite wird dünner | Wer gewinnt?               |
| 2 Silhouetten | 0,8–2      | Jedes Schiff mit eigener Form und Größe, Wracks treiben                           | Womit kämpfen sie?         |
| 3 Details     | über 2     | Triebwerke, Bugkanonen, Schildtreffer, Rümpfe brechen auseinander                 | Macht Spaß anzusehen       |

Farben wie auf der Karte: eigene Angriffe orange, Verteidiger blau, feindliche Flotten rot.
Die Farbe sagt immer die Seite, nie den Schiffstyp.

## Silhouetten

Eigene, schlichte und kantige Vektorformen von oben, keine verkleinerten Bilder:

- Die vorhandenen Schiffsbilder sind Szenen in Schrägansicht mit Hintergrund. Sie lassen sich weder
  drehen noch sauber verkleinern.
- Ein Merlin ist bei Zoom 2 nur rund 18 Pixel lang. Da zählt allein der Umriss.
- Eine Form aus 6–18 Punkten je Hälfte lässt sich in jeder Seitenfarbe zeichnen, drehen und zerbrechen.

**Regel: ein Schiff, ein Merkmal.** Jede Form hat genau eine Eigenheit, die auch bei 16 Pixeln
übrig bleibt. Die Rolle steckt in der Formfamilie:

| Familie             | Schiff    | Merkmal                                | Länge |
| ------------------- | --------- | -------------------------------------- | ----- |
| Jäger, spitz        | Merlin    | lange Nadel, kleine Flügel hinten      | 9     |
|                     | Comet     | breites Dreieck                        | 11    |
|                     | Javelin   | nach vorn gezogene Flügel              | 13    |
|                     | Sentinel  | vier Arme, ein X                       | 14    |
| Schwere Schiffe     | Ares      | breite Schultern mit zwei Kanonen      | 22    |
|                     | Hammer    | breiter Rumpf, Bombenschächte seitlich | 26    |
| Großkampfschiffe    | Nova      | massige Speerspitze, kurzer Schaft     | 28    |
|                     | Horus     | Doppelspitze                           | 40    |
|                     | Reaper    | Bastion mit seitlichen Gondeln         | 54    |
| Arbeit, stumpf      | Mole      | Bohrspitze auf kurzem Rumpf            | 10    |
|                     | Titan     | Stufenbohrer mit breiten Stützen       | 20    |
|                     | Collector | Krabbe mit zwei dünnen Zangen          | 10    |
|                     | Reclaimer | offene Greifarme, Flossen hinten       | 20    |
| Fracht und Siedlung | Courier   | schmaler Kasten                        | 10    |
|                     | Hauler    | Reihe von Containern                   | 22    |
|                     | Settler   | runder Kopf, dicker Leib               | 26    |

Länge in Welteinheiten; eine Station misst zum Vergleich 44–128 im Kern. Die Reihenfolge folgt der
Crew, aber gestaucht: Der Reaper braucht 60-mal so viel Crew wie der Merlin und ist sechsmal so lang.
Miner und Frachter brauchen eine Form, weil alle angedockten Schiffe mitverteidigen.

**Mehr Tiefe ohne Bilder:**

- **Dunkler Rumpf, farbige Kante,** sobald ein Schiff groß genug ist. So wirkt der Reaper wie ein
  Koloss und nicht wie ein orangefarbener Fleck.
- **Triebwerksflamme** hinten, damit die Flugrichtung sofort klar ist.
- **Bruchstücke aus derselben Form:** Ein zerstörtes Schiff wird entlang einer Linie geteilt, die
  Hälften treiben grau auseinander. Kein zusätzliches Bild je Schiff.
- **Waffen nach Größe:** Jäger schießen kurze dünne Striche, Großkampfschiffe seltene dicke Strahlen,
  Hammer werfen Bomben auf die Station.

**Nutzen über den Kampf hinaus:** Dieselben Formen können die Pfeilspitzen fliegender Flotten beim
Heranzoomen ersetzen und als Symbole im Fleet-Reiter, im Startdialog und im Kampfbericht stehen.
Dadurch sieht jeder sie täglich, nicht nur im Kampf.

**Bildrechte.** Die Formen werden neu entworfen und nicht von den vorhandenen Bildern abgepaust. Auf
dem Reaper-Bild steht ein „AEGIS“-Logo, die Schiffsbilder sehen nach Fremdmaterial aus. Ihre
Herkunft muss vor dem ersten Deploy geklärt sein.

## Ablauf der Szene

| Anteil   | Phase          | Bild                                                                                |
| -------- | -------------- | ----------------------------------------------------------------------------------- |
| 0–10 %   | Anflug         | Keil löst sich auf, Verteidiger legen von der Station ab                            |
| 10–75 %  | Schlagabtausch | Schüsse, Verluste gleichmäßig verteilt, kleine Schiffe zuerst                       |
| 75–88 %  | Entscheidung   | die letzten Schiffe des Verlierers fallen                                           |
| 88–100 % | Ausklang       | Bomber treffen die Station, Beute wird geladen, Bruchstücke treiben zum Trümmerfeld |

### Dauer

**30 Sekunden bis 10 Schiffe, danach 10 Sekunden mehr je Verdopplung, höchstens 90.** Gezählt werden
alle Schiffe beider Seiten.

| Schiffe | 10   | 20   | 40   | 80   | 160  | 320  | 640 und mehr |
| ------- | ---- | ---- | ---- | ---- | ---- | ---- | ------------ |
| Dauer   | 30 s | 40 s | 50 s | 60 s | 70 s | 80 s | 90 s         |

- Je Verdopplung und nicht je Schiff, sonst liefe ein Kampf mit 300 Schiffen eine Viertelstunde.
- Der kürzeste Rückflug zum nächsten Stationsplatz dauert auch mit Warp rund 7 Minuten. Die Szene ist
  also immer vorbei, bevor die Überlebenden zu Hause sind.
- Unter **Watch battle** gibt es doppelte Geschwindigkeit und Überspringen.

- **Tödlicher Treffer:** Jeder Verlust wird sichtbar von einem noch lebenden Gegner oder der Station
  abgeschossen. Die Verluste stehen im Bericht, die Szene sucht nur den Schützen dazu aus.
- **Explosion:** Blitz, Funken und Druckwelle. Großkampfschiffe brennen vorher knapp eine Sekunde.
- **Stationsverteidigung** schießt sichtbar mit und wird nie zerstört, genau wie in der Regel.
- **Niemand da:** Trifft der Angriff auf keine Schiffe, dauert die Szene nur 12 Sekunden.
- **Vernichtung:** Fällt die Integrität auf 0, zerbricht die Station am Ende.
- **Trümmer:** Das Trümmerfeld aus dem Kampf erscheint erst mit dem Ausklang.
- **Große Flotten:** Bis zehn Schiffe eines Typs eins zu eins, darüber immer langsamer wachsend, wie
  bei den Keilen heute. Höchstens etwa 60 Schiffe je Seite. Jeder Typ ist mit mindestens einem Schiff
  vertreten, die echten Zahlen stehen im Bericht.
- **Mehrere Wellen** an derselben Station laufen nacheinander. Trifft die nächste ein, während noch
  eine läuft, wird die laufende schneller zu Ende gespielt.
- **Weniger Bewegung:** Wer das im System eingestellt hat, sieht ein Standbild mit Ergebnis.

## Wer sieht was

Die Szene zeigt nie mehr als der Bericht. Gefiltert wird auf dem Server.

| Zuschauer                         | Sicht                                                        |
| --------------------------------- | ------------------------------------------------------------ |
| Angreifer mit Überlebenden        | beide Seiten vollständig                                     |
| Angreifer, alles verloren         | eigene Schiffe; Gegner nur als Mündungsfeuer aus dem Dunkeln |
| Verteidiger                       | beide Seiten vollständig                                     |
| Allianz eines Beteiligten         | wie dieses Mitglied                                          |
| Fremde mit der Station im Scanner | Symbol, namenlose Schwärme nach Größenklasse, grobe Richtung |
| Fremde ohne Scanner               | nichts                                                       |

## Technik

- **Dateien** in `apps/frontend/src/features/map/world/`: `battle-scene.ts` (reine Szene),
  `fleet-layout.ts` (sichtbare Schiffe und Aufstellung, auch für fliegende Flotten),
  `battle-player.ts` (was wann läuft: live, Wellen, Wiedergabe), `CombatLayer.ts` (Zeichnung) und
  `ship-sprites.ts` (Textur-Atlas).
- **Formen als Daten** in einer Datei, Schlüssel ist der Schiffsschlüssel. Ein Test stellt sicher,
  dass jedes Schiff eine Form hat.
- **Ein Textur-Atlas** aus den Formen beim ersten Bedarf, danach nur noch eingefärbte Sprites. Der
  bestehende Messtest für `TripLayer` (gezeichnete Formen statt Zeit) ist das Vorbild für die Grenze.
- **Szene als reine Funktion:** `(Bericht, Sekunde) → Positionen, Schüsse, Verluste`. So lassen sich
  Verluste und Sieger ohne Grafik testen: Am Ende stimmen die sichtbaren Überlebenden im Verhältnis
  zum Bericht.
- **Server:** `GET /world/battles` listet die Kämpfe der letzten 105 Sekunden im Kartenausschnitt.
  Wer den Kampfbericht lesen darf, bekommt genau diesen Bericht; alle anderen mit der Station im
  Scanner nur Ort, Sieger, Größenklassen und die Anflugrichtung in 45°-Schritten. Die Karte fragt im Takt der Reisen (alle fünf
  Sekunden und nach jeder Ankunft).
- **Dauer** steht als `battleSeconds` in `@orions-frontier/game-config`.

## Umsetzung in Scheiben

1. **Formen:** 16 Silhouetten, Vorschauseite für die Abnahme. Du entscheidest, bevor weitergebaut
   wird.
2. **Szene** als reine Funktion mit Tests.
3. **Karte:** Stufen 0–2, live und über **Watch battle**.
4. **Fremde Zuschauer** mit gefiltertem Endpunkt. Gehört fest zum Feature.
5. **Details:** Stufe 3, Stationstreffer, Vernichtung, Bruchstücke.
6. **Formen überall:** fliegende Flotten, Fleet-Reiter, Bericht.

Nach Scheibe 4 ist das Feature vollständig nutzbar. Es ändert keine Spielregel und braucht keine Migration.

## Entscheidungen

Bestätigt am 2026-12-24:

- **Stil:** schlicht und kantig, ohne viele Innenlinien.
- **Fremde Kämpfe** sieht jeder mit der Station im Scanner, anonym wie unter
  [Wer sieht was](#wer-sieht-was).
- **Dauer** hängt an der Zahl der Schiffe und ist länger als 20 Sekunden.

## Offene Frage

**Ergebnis verraten?** Während der Live-Szene läuft das Logbuch normal weiter, es verrät also den
Ausgang. Es zu verzögern hielte die Spannung, aber auch wichtige Informationen zurück.
