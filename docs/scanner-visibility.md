# Scanner, Radar und räumliche Sichtbarkeit

Sichtbarkeit wird ausschließlich räumlich bestimmt. Jede Station erzeugt mit ihrem eigenen
Scannerlevel einen Erfassungskreis in Weltkoordinaten. Der Spieler sieht die Vereinigung der Kreise
aller eigenen Stationen. Sektoren sind keine Sichtbarkeits- oder Berechtigungsgrenze.

## Regeln

Für einen Punkt `p` und die eigenen Stationen `s` gilt:

```text
gescannt(p) = eigenes Objekt
              oder es existiert eine eigene Station s mit
              (p.x - s.x)² + (p.y - s.y)² <= scannerRange(s)²
```

- Die Prüfung erfolgt serverseitig in Welt-Units. Ein Objekt auf der Kreisgrenze gilt als gescannt.
- Jede Station verwendet nur ihr eigenes Scannerlevel. Überlappende Kreise verstärken sich nicht.
- Eigene Stationen, Schiffe und Missionen bleiben unabhängig von der Abdeckung sichtbar.
- Berechtigungsprüfungen verwenden dieselbe Regel wie Kartenabfragen. Eine bekannte UUID umgeht den
  Scanner nicht. Außerhalb der Abdeckung antworten Detail- und Aktionsendpunkte mit `NOT_FOUND`.
- Die Prüfung läuft unmittelbar vor dem Anlegen eines Auftrags erneut. Eine ältere Kartenantwort ist
  keine Berechtigung.
- Ein Auftrag darf jedes Ziel verwenden, das irgendeine eigene Station erfasst. Das Wissen wird im
  eigenen Stationsnetz geteilt, Entfernung und Reisezeit bleiben die Kosten.
- **Allianz-Radar:** Mit Allianz und der Forschung Linked Alliance Scanner sind die „eigenen
  Stationen“ die Stationen aller Mitglieder; ohne die Forschung nur die eigenen. Es zählt die
  Forschung des Betrachters, nicht die der Mitglieder, deren Stationen er sieht.
  Jede Station nutzt ihr Scannerlevel und die Sensor-Arrays-Forschung ihres Besitzers. Die Regel
  gilt für Sicht und Aufträge gleichermaßen. Persönlich bleiben die von eigenen Schiffen
  bearbeiteten Asteroiden außerhalb der Abdeckung und die Forschungssperre der Adern. Nach Austritt
  oder Rauswurf gilt sofort wieder nur das eigene Netz.
- **Ressourcensuche** (`GET /world/resource-search`): listet Asteroiden, Wracks und Trümmer mit
  einer Ressource nur innerhalb der Abdeckung, mit derselben Adern-Forschungssperre wie die Karte,
  nächste zuerst und auf 50 begrenzt. Mit `resource=wreck` listet sie alle Wracks und Trümmer mit
  Restladung.
- Die Karte zeichnet die Allianzabdeckung als eine Fläche mit einer Außenkontur; Lücken im Netz
  erscheinen als eigene Kontur. Testdaten: `apps/api/src/tools/dev-alliance.ts`.

Die Scannerreichweite liegt ausschließlich in `@orions-frontier/game-config` (`scanner_range`:
Level 0 = 0, Level 1 = 1.000, bis Level 5 je +500, danach je +200, Level 15 = 5.000, mal Sensor
Arrays). API, Bots und
UI verwenden denselben berechneten Wert. `GET /stations` liefert ihn als `scannerRange`; das Frontend rechnet ihn nicht
selbst aus.

## Sichtbarkeit nach Objekttyp

| Objekt                       | Außerhalb der Abdeckung                     | Innerhalb der Abdeckung                        |
| ---------------------------- | ------------------------------------------- | ---------------------------------------------- |
| Asteroid                     | Position (`scanned: false`, Details `null`) | Größe, Adern und Restmengen                    |
| Fremde Station               | Name, Position, Besitzer, neutrales Bild    | grobes `visualProfile` (Tiers 0–3)             |
| Trümmer (`kind` debris)      | unsichtbar                                  | wie ein Asteroid: Größe, Adern, Restmengen     |
| Wrack (Frachter, Ruine, Tor) | wie ein Asteroid: Position, Größe, Art      | wie ein Asteroid: Adern und Restmengen         |
| Kampfflotte, Mission         | unsichtbar                                  | Radarkontakt: Position, Vektor, grobe Signatur |
| Fremder Kampf                | unsichtbar                                  | Ort, Sieger, Größenklassen beider Seiten       |
| Fremder ziviler Verkehr      | schwacher Punkt ohne Signatur               | Radarkontakt                                   |
| Eigene Station, Reise        | vollständig                                 | vollständig                                    |

- Miner dürfen unscannte Asteroiden blind anfliegen. Zusammensetzung und Reserve werden für den
  Spieler sichtbar, sobald eine eigene Zuweisung dort ihre erste Ladung auf den Rückweg schickt.
- Angriffe dürfen jede Station auf der Karte treffen, auch außerhalb der Abdeckung. Die
  Kampfprognose nutzt in der Abdeckung den Scanner. Außerhalb schätzt sie nur die Siegchance aus
  dem eigenen letzten Kampfbericht, also dem, was Überlebende beim Ziel gesehen haben; ohne
  Bericht fliegt die Flotte blind.
- Trümmer, fremde Bewegungen und Bergung bleiben an die Abdeckung gebunden. Trümmer sind
  Asteroiden der Art `debris`; der Server filtert sie außerhalb der Abdeckung aus Liste und
  Detail, außer eine eigene Zuweisung hat sie schon aufgedeckt.
- Wracks zeigen ihre Form überall, damit Ruinen und Tore als Ziele auffallen; ihr Inhalt und die
  Zuweisung von Salvagern brauchen die Abdeckung.
- Fremde Stationsintegrität ist nur in der Abdeckung sichtbar und dann grob in vier Stufen.
- Ausnahme: Ein Angriff auf eine eigene Station ist sofort als eingehender Angriff mit Ankunftszeit
  sichtbar, auf der Karte als Markierung an der Station, ohne Zusammensetzung und Herkunft der
  Flotte. Mit Signature Analysis sieht der Verteidiger beides vorab, auf der Karte als Flugbahn. Nach dem Kampf zeigt der Kampfbericht im Logbuch dem
  Verteidiger Angreifer, Herkunftsstation und Koordinaten.
- Allianz: Eingehende Angriffe auf Mitglieder und Kampfberichte von Mitgliedern sehen alle
  aktuellen Mitglieder mit genau den Feldern des betroffenen Mitglieds (dessen Signature Analysis,
  nicht die eigene), aber nur ab dem eigenen Beitritt. Austritt oder Rauswurf entzieht sie sofort.
- Der Angreifer sieht Verteidigung, angedockte Schiffe und deren Verluste nur, wenn mindestens ein
  Schiff heimkehrt; sonst nur die Gesamtzahl der Verteidigerverluste.
- `visualProfile` enthält keine exakten Gebäudelevel, Flottenzahlen, Fracht- oder Auftragsdaten.
- Ein Radarkontakt enthält keine Start- und Zielkoordinaten, keine Fracht, keine Assignment-ID,
  keinen Missionsbesitzer und keine exakte Gruppengröße. Eine Flotte (Angriff, Rückflug,
  Garnisonsflug) trägt in der Abdeckung nur ihre Größenklasse (`sizeClass`: unter 10, 10–49,
  50–149, 150+); die Karte zeigt sie als roten Keil leichter Schiffe. Nur ein Angriff auf eine
  eigene Station mit Signature Analysis bekommt die `formation` (leichte und Capital-Schiffe) und die `fleet` (Anzahl je Schiffstyp). Der Client interpoliert kurz zwischen den
  Fünf-Sekunden-Aktualisierungen.
- Trümmer tragen in der Abdeckung ihren Entstehungszeitpunkt (`createdAt`), damit die Karte sie bis zum
  Ende der Kampfszene zurückhält.
- Ein Kampf (`GET /world/battles`) zeigt Beteiligten und ihrer Allianz genau den Kampfbericht, den sie
  auch im Logbuch lesen dürfen. Alle anderen brauchen die Station in der Abdeckung und sehen weder
  Namen noch Schiffstypen, Zahlen oder Herkunft, nur die Anflugrichtung in 45°-Schritten. Details in `docs/visible-combat.md`.
- Verliert ein Spieler eine Station, laufen eigene Aufträge weiter; die Abdeckung schrumpft sofort.
- Kyber- und Astatine-Adern sind zusätzlich an Forschung gebunden (Spectral bzw. Deep Spectral
  Analysis). Gefiltert wird pro Ader in SQL; ein Asteroid ohne sichtbare Ader fehlt ganz. Wracks
  und Trümmer sind davon ausgenommen: Sie zeigen und liefern jede Ressource. Details in
  `docs/research.md`.

## Umsetzung

`services/map/scanner-visibility.ts` enthält nur die gemeinsame Regel:
`getUserScannerCoverages`, `getResearchModifiers`, `isPointVisible` (quadrierte Distanz ohne
Wurzel), `visibleChunkBounds` und `scannerChunkBounds`. Objektservices laden ihre Daten selbst; es gibt
keine zweite Distanzformel in SQL, Bots oder Frontend.

- **Statische Objekte:** PostgreSQL grenzt über Chunkindizes auf Kameraausschnitt ∩
  Scanner-Bounding-Boxes ein, der API-Prozess prüft danach den exakten Kreis. Ohne Schnittmenge
  entfällt die Abfrage.
- **Detailzugriffe:** Laden per Primärschlüssel, danach Punktprüfung.
- **Reisen:** Start- und Zielkoordinaten werden beim Anlegen gespeichert. Die aktuelle Position wird
  pro Antwort aus der Zeit interpoliert; aktive Reisen liest ein partieller Index auf
  `status = 'traveling'`. Positionen werden nicht laufend in die Datenbank geschrieben.
- **Frontier:** Sektoren und Stationsplätze sind öffentliche Weltmetadaten. `GET /world/sectors`
  liefert alle Sektoren, alle Plätze mit Zustand (frei, reserviert, belegt; belegt mit Stationsname
  und Besitzerart, reserviert ohne Mission oder Besitzer; freie und reservierte erst mit Colony
  Logistics) und die unbekannten Randkoordinaten. Diese
  bestimmt SQL über die vier Nachbarn jedes Sektors (`NOT EXISTS`, nächste 32 Ziele). Drohne und
  Settler hängen nicht von der Objektsichtbarkeit ab.

`getUserScannerCoverages` (`services/station/scanner-coverage.ts`) hält die Kreisliste jeder
Allianz im Speicher des API-Prozesses. Jede Anfrage liest `alliances.coverage_version` per
Primärschlüssel und lädt neu, wenn die Version nicht passt. Die Version kommt aus einer Sequenz und
ändert sich in derselben Transaktion wie die Abdeckung: Station gegründet oder vernichtet, Scanner
fertig, Sensor Arrays fertig, Mitglied beigetreten, ausgetreten oder entfernt
(`touchAllianceCoverage`). Gemessen mit 20 Mitgliedern × 4 Stationen und 20.000 Asteroiden:
`GET /world/chunks` 57 ms p95 für ein Mitglied, 87 ms ohne Allianz. Überlappende Chunkbereiche
werden deshalb nicht zusammengelegt.

Eine materialisierte aktuelle Reiseposition, eine `VALUES`-CTE für viele Stationen, GiST oder PostGIS
kommen erst, wenn Messungen es verlangen: mehr als 10.000 aktive Reisen, `GET /world/trips` über
100 ms p95 oder ein dominanter Reisescan in `EXPLAIN ANALYZE`.

## Bewusst vertagt

- Tarnung, Sensorsignaturen und unterschiedliche Erkennungsqualität;
- historische Kontakte oder ein persistentes Radarlog;
- Radarstörungen, Nebel und sektorabhängige Modifikatoren.
