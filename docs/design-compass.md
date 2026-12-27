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
- Ein Salvager baut langsamer ab als der Miner seiner Stufe, weil Wracks reicher sind: Collector
  500/h (Mole 600, Laderaum 250 in 30 min), Reclaimer 1.400/h (Titan 1.600, 800 in 34 min).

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

- Kein mechanischer Ertragsbonus fürs Aktivsein. Einzige Ausnahme:
  [tägliche Aufträge](./daily-contracts.md), höchstens drei pro Tag und zusammen etwa ein Sechstel
  eines Tageseinkommens.
- Der Vorteil aktiver Spieler kommt allein daher, dass sie reagieren können: eingehende Angriffe
  sehen und verteidigen, Aufträge umplanen, Gegner mit vollem Lager angreifen.
- Dafür müssen eingehende Angriffe rechtzeitig sichtbar sein.

### Wracks und Planeten

- **Sterne** sind reine Optik, ein Stern pro Sektor aus dem Seed, vorerst ohne Wirkung.
- **Wracks und alte Strukturen** entstehen bei der Sektorgenerierung und verhalten sich wie
  Asteroiden: Wer sie im Scannerkreis hat, kann sie vollständig abbauen. Mehrere Spieler dürfen
  gleichzeitig bergen. Salvager sind die Rolle für Wracks und Kampftrümmer: Bergung funktioniert
  wie Mining (Zuweisung, Abbau mit Abbaurate, Schleife bis leer), nur ohne automatisches
  Weiterfliegen zum nächsten Ziel. Miner bauen keine Wracks und Trümmer ab, Salvager keine
  Asteroiden. Alle Werte sind Startwerte, per Playtest zu prüfen.
  - **Frachterwrack** (zerbrochener Rumpf, treibende Container): 0–4 pro Sektor, auch in der
    Startwelt. Klein ~5.000–15.000, mittel ~15.000–40.000, groß ~40.000–100.000 (seit dem
    [Rohstoffplan](./resource-supply-plan.md) das Fünffache). Drei Inhaltsklassen:

    | Klasse    | Inhalt                                                  | Anteil |
    | --------- | ------------------------------------------------------- | ------ |
    | normal    | Carbon, Titanium, Hydrogenium                           | 70 %   |
    | rare      | Kyber und/oder Astatin, dafür fehlt eine Grundressource | 25 %   |
    | very rare | nur Kyber und Astatin                                   | 5 %    |

    Seit dem Rohstoffplan gelten die Klassen auch in der Startwelt.

  - **Stationsruine** (Ringsegmente, tote Solarflügel): in etwa 9 % der Sektoren außerhalb der
    Startwelt, ~100.000, davon etwa 50 % Kyber oder Astatin. Eine alte Zivilisation hat um sie
    herum abgebaut: Im Radius von etwa 1.200 Einheiten entstehen keine Asteroiden.
  - **Altes Tor, Megastruktur** (riesiger zerbrochener Ring, schwaches Leuchten): in etwa 2 % der
    Sektoren außerhalb der Startwelt, ~400.000, davon etwa 50 % Kyber oder Astatin. Sie steht für
    sich: Der Sektor hat deutlich weniger Asteroiden, 2–3 Felder statt 6–8 und halber
    Hintergrund.
  - Ruine und Megastruktur schließen sich aus; Frachter kommen in jedem Sektor dazu.
  - Playtest: Über mehrere Seeds zählen, wie viele Ruinen und Megastrukturen entstehen und wie weit
    sie von der Startwelt entfernt liegen. Nach der Messung von 1 % auf 2 % angehoben.
  - Optik wie bei Asteroiden: `webp`-Sprite mit Glow, beim Herauszoomen ein Feld-Leuchten. Etwa
    sechs neue Bilder.
    - Frachter: 3–4 Varianten (Rumpf in zwei Teilen, Containerblock, Triebwerk), kantig und
      metallgrau, dreht sich langsam. Glow nach Klasse: normal kaum, rare in der Farbe der
      seltenen Ressource, very rare beide Farben im Wechsel.
    - Ruine: unterbrochener Ring in Stationsgröße mit abgeknickten Solarflügeln, dunkel. Am Rand
      des leeren Radius ein schwacher Staubschleier, ein rotes Warnlicht blinkt.
    - Megastruktur: riesiger zerbrochener Ring mit schwach pulsierendem Leuchten innen, auch
      herausgezoomt sichtbar.
    - Offen: Ob ein entdeckter Sektor mit Megastruktur öffentlich schwach leuchtet. Dann wäre ihre
      Existenz öffentliche Sektormetadaten, nicht ihre Position; Entscheidung nach dem Playtest.

  Zum Vergleich: Ein großer Asteroid hält 200.000–300.000. Technisch ist ein
  Wrack ein Asteroid mit eigener Form (`asteroids.kind`), wie Kampftrümmer auch.

- **Planeten** sind eine nie leere Quelle für eine Grundressource, geben aber weniger als
  Asteroiden. Jeder Sektor hat zufällig 1–3 Planeten, auch in der Startwelt:
  - Ringplanet: reine Optik, ein vorhandenes Gürtelfeld wird als Ring um ihn gezeichnet;
  - Eisplanet: Hydrogenium;
  - Felsplanet: Carbon;
  - Lavaplanet: Titanium.

## Backlog

Die einzige Liste für offene Arbeit und Ideen. Abgeschlossenes steht in der Git-Historie, nicht
hier.

### Danach

1. **Admin-Panel:** zuerst die Bots (wo sie stehen, was sie verfolgen, was sie geschafft haben),
   danach Spieler, Welt und Events wie Meteoritenschauer.
2. **Erster Deploy** nach `deploy/README.md`. Konto, Rechtliches, Auftritt und
   Fehlererfassung sind gebaut, jeder Merge auf `main` geht nach der Einrichtung von selbst live. Es
   fehlen Domain, E-Mail-Anbieter, Betreiberangaben und die Prüfung der Rechtstexte:
   [Startklar](./launch-readiness-plan.md#offene-punkte). Kurz danach: Backups zusätzlich außerhalb
   des Servers ablegen.
3. **Weltbild** nach [Wracks und Planeten](#wracks-und-planeten) und dem
   [Umsetzungsplan](./world-features-plan.md). Sterne sind umgesetzt, Planeten vorerst entfernt
   (offen, ob sie zur Spielphilosophie passen). Das Wracksystem ist fertig: Frachter, Ruinen und
   Superstrukturen (Ancient Gate, Derelict Ark, Dyson Fragment) mit je drei Varianten, Animation,
   Bergung und Admin-Menü zum Finden.
   - **Bilder für alle Wrackstrukturen:** umgesetzt, alle neun Varianten haben gemalte Bilder:
     [Plan für die Karte](./map-first-impression-plan.md), Scheibe 4.
4. **Ruhm und Individualität:** Auszeichnungen in Stufen (eigener Name, nicht „Medaillen“) aus
   den Logbuchdaten, dynamische Titel für alle sichtbar (z. B. größte Flotte, meiste Forschung),
   Hall of Fame der größten Schlachten, Spielerprofil mit Avatar und Beschreibung. Hall of Fame und
   Titel zuerst: [Umsetzungsplan](./hall-of-fame-plan.md). Achievements in fünf Stufen sind
   gebaut: [Plan und Katalog](./achievements-plan.md).
5. **Tägliche Aufträge** einer galaktischen Instanz, abholbar und verfallend. Entwurf mit offenen
   Entscheidungen: [Spec](./daily-contracts.md).
6. **Kopfgeld:** nur auf Spieler, die einen selbst angegriffen haben, keine freie Wahl des Ziels.
7. **Meteoritenschauer:** In regelmäßigen Abständen entstehen neue Trümmer- und Asteroidenfelder
   als Nachschub für die Welt. [Konzept](./meteor-shower.md).
8. **[Kampf sichtbar machen](./visible-combat.md):** Wenn eine Flotte an einer Station ankommt, schießen die Schiffe auf
   der Karte tatsächlich aufeinander (Mündungsfeuer, Treffer, Explosionen, Trümmer bleiben).
   Nur Darstellung des fertigen Kampfberichts, keine zweite Kampfrechnung im Client.
9. **Bots nutzen den Warp-Antrieb:** Bis jetzt fliegen Bots immer ohne Warp. Nach Flugzeit und
   Hydrogenium-Vorrat entscheiden, wie Spieler es im Abflugdialog tun.
10. **Overdrive (Engineering-Forschung):** Laufende Bauaufträge für Gebäude, Forschung und
    Schiffe gegen Ressourcen beschleunigen. Preis „1 % Zeit = 1 % Preis“ im Ressourcenmix des
    jeweiligen Auftrags, einmal pro Auftrag. Später können Core-Items als alternative Bezahlung
    dienen.
11. **Ancient Gate halten:** Ein langfristiges Ziel für Allianzen: ein Ancient Gate einnehmen und
    gegen andere halten. Ein dauerhaftes Feature der Welt, kein Spielende. Vor dem Bau zu klären:
    - Heute ist das Gate ein Wrack, das jeder leer bergen kann. Ein haltbares Gate darf nicht
      verschwinden.
    - Kampfschiffe kämpfen bisher nur an Stationen ([Asteroiden](#asteroiden)). Wird das Gate selbst
      zum Ziel, oder hält es, wer daneben eine Station verteidigt?
    - Was das Halten bringt: Ruhm, ein Titel oder ein Vorteil. Und was verhindert, dass die stärkste
      Allianz es für immer behält.
12. **Ton:** Leises Ambiente auf der Karte und wenige kurze Effekte, z. B. Lieferung, Abflug
    und Treffer in der Kampfwiederholung. Lautstärke und Stummschalten in den Einstellungen; Browser
    erlauben Ton erst nach der ersten Eingabe. Offen: Stil und Herkunft der Sounds samt Lizenz.
13. **Benachrichtigungen außerhalb des Tabs:** Angriff, Kampf, Forschung, freier Bauplatz, volles
    Lager und Nachrichten, mit eigenem Ton je Art. Für Browser am PC umgesetzt, offen ist das Handy:
    [Umsetzungsplan](./notifications-plan.md).
14. **Handy:** Das Spiel auf schmalen Bildschirmen bedienbar machen. Zuerst die Kopfleiste, in der sich
    Stationsname, Symbole und Rohstoffe überlappen.

### Später, nur bei nachgewiesenem Bedarf

- **Core-Items aus Wracks (Ersatzbank, Konzept offen):** Jedes Wrack enthält ein Item in
  Raritätsstufen, das in den Core eingesetzt die Station stärkt (z. B. Bauzeit −20 %,
  Verteidigung +50 %). Offene Fragen: wer das Item beim Bergen bekommt, Station oder Account,
  tauschbar, Verlust bei Zerstörung, Anzahl Slots. Items würden über die vorhandenen Boni wirken,
  keine zweite Rechenstrecke; Obergrenzen gelten weiter.
- Rückmeldung ohne Toasts: Das Ergebnis einer Aktion erscheint schön und sichtbar dort, wo sie
  passiert ist (Station, Karte, Panel), statt als Einblendung am Rand.
- Ranking: eigener Rang mit Nachbarn ±3 und Aufstieg der letzten drei Tage.

- Weitere Ressourcen, Gebäude oder Schiffsklassen, bevor der Grundtakt sitzt.
- Stationsbild: Landepads, Solar- und Radiatorflügel, Verkehr je Schiffsklasse.
- Handel, Betriebskosten.
- Radar: Tarnung, Radarlog (siehe `docs/scanner-visibility.md`).
- Adressbuch, verteilt statt als eigene Liste: Spielernamen überall (Allianz, Nachrichten,
  Kampfberichte) klickbar, die Kamera fährt zur Station auf der Karte.
- Wurmlöcher als schnelle Verbindung zwischen fernen Sektoren.
- Mobile Platforms als mögliche Tier-5-Forschung, Konzept offen.
