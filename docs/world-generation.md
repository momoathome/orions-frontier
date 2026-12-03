# Weltgenerierung und persistente Frontier

Stand: ein Sektortyp mit Stationsplätzen, Startplatzwahl auf der Karte, Voyager-Drohne und
Kolonieschiff mit Fracht sind umgesetzt ([Spec](./sector-expansion.md)). Weitere Wertänderungen
benötigen reale Spielverläufe.

Die Welt ist deterministisch, persistent und gemeinsam. Asteroiden besitzen endliche Vorräte und
werden nicht automatisch ersetzt. Neue Ressourcen entstehen zunächst durch Exploration und weitere
Stationen, nicht durch Respawn oder persönliche Parallelwelten.

Sektoren sind Container für Generierung, Objektzuordnung, Stationsplätze und die globale Frontier.
Ihre Existenz und ihre Plätze sind öffentliche Weltmetadaten. Inhalte wie Asteroiden, fremde Stationen,
Trümmerfelder und Flotten werden unabhängig davon nur innerhalb stationseigener Scannerkreise
ausgeliefert.

## Startwelt

Eine frische Welt verwendet standardmäßig `INITIAL_SECTOR_RADIUS: 1` und erzeugt damit einen
zusammenhängenden Bereich von `3 x 3` Sektoren. Ein Sektor ist `6.000 x 6.000` Welteinheiten groß.
Seltene Rohstoffe liegen dort wie überall an den Sektor-Ecken.

## Sektoren und Plätze

Es gibt einen Sektortyp. Jeder Sektor erhält aus seinem Seed 3, 4 oder 5 Felder mit je 12
Asteroiden; der Hintergrund hängt an der Feldzahl (3 → 48, 4 → 40, 5 → 30). Dazu kommen 6–8
Stationsplätze ohne Typ. Um jeden Platz bleibt Raum für eine Startertasche; innerhalb dieser Grenze
liegen Plätze möglichst nah an Feldern.

Ein Platz ist frei, reserviert (ein Kolonieschiff ist unterwegs) oder belegt. Plätze und ihr Zustand
sind öffentlich; eine Reservierung verrät weder Mission noch Besitzer. Die Startplatzwahl zeigt alle
Plätze, die Karte (`GET /world/sectors`) freie und reservierte erst mit Colony Logistics. Eine
vernichtete Station gibt ihren Platz frei.

Die Startertasche entsteht erst bei der Gründung durch einen Neuspieler und enthält zwei Carbon-,
zwei Titanium- und einen kleineren Hydrogenium-Asteroiden. Danach sind diese Asteroiden öffentlich
und folgen den normalen Mining-Regeln. Kolonien erhalten keine Startertasche.

Neuspieler wählen ihren Platz auf der Karte; vorausgewählt ist der freie Platz nächst dem Zentrum.
Ist keiner frei, öffnet das System transaktional einen Sektor neben einem bekannten, möglichst nah
am Zentrum. Gleichzeitige Gründungen dürfen weder denselben Platz noch denselben neuen Sektor doppelt
beanspruchen.

Mit jedem Neuspieler entstehen 1–2 Bots (aus seinem Seed), nur auf freien Plätzen seines Sektors.
Neue Bots öffnen keinen Sektor; bestehende Bots erkunden und kolonisieren wie Spieler.

## Generator

Der aktive Generator besitzt genau einen Pfad:

1. Sektorgrenzen und reservierte Stationsbereiche bestimmen;
2. wenige ressourcenspezifische Wolken und Gürtel erzeugen;
3. einen dünnen Hintergrund verteilen;
4. Mindestabstände über ein räumliches Raster sichern;
5. Asteroiden mit endlichen, größenabhängigen Vorräten und Adern erzeugen;
6. Kulisse aus eigenen Seed-Strängen setzen: ein Stern pro Block aus 2×2 Sektoren (Farbe und
   Größe gewichtet, rote Zwerge häufig, blaue Riesen selten). Er reicht in keine Startertasche.
   Die Kulisse liegt öffentlich in `sectors.features` und hat keine Spielwirkung.
7. Wracks aus eigenen Strängen setzen (`WRECKS` in `world-config.ts`): 0–4 Frachter pro Sektor
   (klein/mittel/groß, Inhalt normal/rare/very rare etwa 70/25/5, in der Startwelt nur normal).
   Außerhalb der Startwelt höchstens ein Wahrzeichen: eine Stationsruine (~9 %, ~20.000, 50 %
   selten), die ihren Umkreis von 1.200 räumt, oder ein Altes Tor (Megastruktur, ~2 %, ~80.000),
   dessen Sektor nur 1–2 Felder und halben Hintergrund hat. Wracks sind Asteroiden mit eigener
   `kind`; nur Salvager bergen sie, und sie zeigen und liefern alle Ressourcen auch ohne Forschung.
   Astatin wiegt in Wracks nur 0,4 seines Platzes (`ASTATINE_WEIGHT`), liegt also nie über dem
   Kyber daneben; die größte Ader ist immer die primäre.

Seed und Koordinaten bestimmen das Ergebnis vollständig. Persönlichkeiten, alternative
Generatorvarianten, Feature Flags, Legacy-Fallbacks und persistierte Field-Objekte existieren
nicht.

## Exploration

Die Kamera erzeugt keine Welt. Neue Sektoren entstehen nur durch die Voyager-Drohne oder, wenn kein
Platz mehr frei ist, durch die Gründung eines Neuspielers:

1. Die Karte zeigt die unbekannten orthogonalen Nachbarn bekannter Sektoren als Nebel-Kachel.
2. Ein Klick startet eine Drohne gegen Ressourcen (400 Hydrogenium, 150 Carbon, 150 Titanium). Sie
   bindet kein Schiff. Das setzt Long-Range Survey voraus; gleichzeitig fliegen höchstens
   1 + Frontier Charter Drohnen pro Account.
3. Bei Ankunft wird der Zielsektor idempotent erzeugt und gemeinsam entdeckt. Die Drohne kehrt nicht
   zurück.

Die Eindeutigkeit von `(sectorX, sectorY)` verhindert, dass parallele Expeditionen denselben Sektor
mehrfach anlegen.

## Kolonisation

Ein Settler (Werft, Colony Logistics 1, Shipyard 4) fliegt zu einem freien Platz eines bekannten
Sektors und reserviert ihn beim Start. Die Fracht wählt der Spieler im Lade-Modal: mindestens der
Startbestand einer neuen Station (250 Carbon, 300 Titanium, 275 Hydrogenium), höchstens der
Frachtraum (2.000). Sie wird in derselben Transaktion vom Lager abgebucht. Geprüft werden außerdem
Eigentum, das Stationslimit aus der Forschung (Kolonisierungen im Flug zählen mit) und dass der
Account im Zielsektor noch keine Station hat.

Bei Ankunft entsteht die Station auf dem Platz; ihr Startbestand ist genau die Fracht. Der Settler
ist verbraucht, die Kolonie erhält keine Schiffe und keine Startertasche. Wird die Ursprungsstation
während des Flugs vernichtet, fliegt der Settler weiter und gründet die Kolonie.

## Seltene Ressourcen

Jeder Punkt, an dem sich vier Sektoren treffen, trägt ein Rare-Feld (`CORNER_FIELD`: Radius 800,
6–10 Asteroiden aus dem Ecken-Seed). Ecke `(cx, cy)` ist die linke obere Ecke von Sektor `(cx, cy)`; ihre Sorte folgt einem
Schachbrett:

```text
abs(cx + cy) gerade   -> Kyber
abs(cx + cy) ungerade -> Astatine
```

Damit berührt jeder Sektor, auch in der Startwelt, genau zwei Kyber- und zwei Astatine-Ecken. Das
Feld entsteht aus einem eigenen Ecken-Seed, jedes Viertel liegt in genau einem Sektor und erhält
bis auf einen gleich viele Asteroiden; jeder Sektor übernimmt beim Erzeugen nur sein Viertel. Stationsplätze halten
`RADIUS + SAFE_SPAWN_RADIUS` Abstand zu den Ecken, damit kein Viertel verloren geht. Die andere
seltene Ressource entsteht in einem Ecken-Feld nicht; Felder und Hintergrund bestehen nur aus
Grundrohstoffen.

Liegt im eigenen Sektor kein Kyber-Asteroid im Umkreis von 3.000 (`SLOT_KYBER_RADIUS`, Scanner Stufe 5)
eines Platzes, streut der Generator zuletzt einen kleinen Kyber-Asteroiden dorthin, außerhalb aller
Startertaschen und Ecken-Felder. So findet jeder Spieler nach Spectral Analysis Kyber.

Die Resource-Definition markiert Astatine und Kyber als `rare`. Massive Asteroiden dürfen `rare`
Ressourcen nicht als Primär- oder Sekundärader enthalten; als Trace-Ader bleiben sie erlaubt.

Ecken-Felder verwenden eine eigene Größenverteilung ohne massive Asteroiden und enthalten damit keine
frühen sechsstelligen Rare-Jackpots.

## Erschöpfung und Balance

Ein erschöpfter Sektor bleibt bestehen. Stationen und Reisen werden nicht gelöscht. Automatischer
Asteroiden-Nachschub, private Vorkommen und unendliche Reserven sind nicht vorgesehen.

Die aktuelle Baseline schützt folgende Größenordnungen:

- Starterziele liegen ungefähr zwei bis vier Flugminuten entfernt.
- Ein erster voller Mole-Rundlauf dauert ungefähr 12 bis 19 Minuten.
- Drei Mole benötigen für einen kleinen Starterasteroiden ungefähr 2 bis 4,5 Stunden.
- Ein voll belegter Sektor besitzt bei drei Mole je Station ungefähr 3 bis 9 Tage
  Referenzvorrat.

Nachschub wird erst geplant, wenn reale Spielstände zeigen, dass Exploration und Kolonisation alte
Standorte nicht ausreichend tragfähig halten. Die kleinste mögliche Rückfalloption wären seltene
neue kleine Basisasteroiden mit erneut endlichem Vorrat.

## Verbindliche Prüfungen

- Derselbe Seed und dieselben Koordinaten erzeugen denselben Sektor.
- Es existiert nur ein aktiver Generatorpfad und ein Sektortyp.
- Eine frische Welt enthält genau die konfigurierte zusammenhängende Sektormenge.
- Jeder Sektor hat 6–8 Plätze mit Raum für eine Startertasche.
- Jeder Platz hat Kyber im Umkreis von 3.000.
- Jeder 2×2-Sektorblock hat genau einen Stern; er verdeckt keinen Platz.
- Ruine und Tor liegen nie im selben Sektor und nie in der Startwelt; im Räumradius einer Ruine
  liegt kein Gestein und kein Platz.
- Ein Platz wird nie doppelt belegt oder reserviert, auch bei gleichzeitigen Gründungen.
- Drohnen erzeugen nur angrenzende unbekannte Sektoren, jeden genau einmal, und kehren nicht zurück.
- Sektorexistenz macht enthaltene Weltobjekte nicht ohne Scannerabdeckung sichtbar.
- Eine Kolonie erhält genau ihre Fracht und keine kostenlose Ausstattung.
- Spieler und Bots verwenden bei gemeinsamen Aktionen dieselben Kosten und Zeiten.
- Erschöpfte Asteroiden und Sektoren regenerieren nicht automatisch.
- Orthogonale Nachbarsektoren besitzen unterschiedliche seltene Schwerpunkte.
