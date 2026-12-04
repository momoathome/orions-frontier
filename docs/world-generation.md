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
zusammenhängenden Bereich von `3 x 3` Sektoren. Ein Sektor ist `8.000 x 8.000` Welteinheiten groß.
Seltene Rohstoffe liegen dort wie überall an den Sektor-Ecken.

## Sektoren und Plätze

Es gibt einen Sektortyp. Zuerst entstehen 6–8 Stationsplätze ohne Typ (meist 6–7) an zufälligen
Punkten, mindestens 2.200 voneinander und 1.100 vom Sektorrand entfernt, damit auch Plätze
benachbarter Sektoren den Abstand halten. Passen weniger als 6, würfelt der Sektor seine Plätze
neu (bis zu achtmal); ein dichteres Packen sähe wie ein Raster aus.

Danach erhält jeder Sektor aus seinem Seed 6, 7 oder 8 Felder mit je 22 Asteroiden; der
Hintergrund hängt an der Feldzahl (6 → 54, 7 → 45, 8 → 34; dünn, damit die Felder als Felder erkennbar sind). Jedes Feldzentrum ist der beste von
24 Kandidaten: möglichst weit von allen Plätzen und anderen Feldern. Felder liegen so zwischen den
Plätzen. Wolken haben einen Radius von 800–1.300, Gürtel sind 1.600–2.600 lang und 350–650 breit;
Asteroiden halten 200 Abstand zueinander.

Die Größe eines Feld-Asteroiden hängt am Abstand zum nächsten Platz (`FIELD_SIZE_BY_DISTANCE`):

| Abstand     | klein | mittel | groß |
| ----------- | ----- | ------ | ---- |
| unter 1.600 | 45 %  | 55 %   | –    |
| 1.600–2.400 | 5 %   | 30 %   | 65 % |
| ab 2.400    | –     | 15 %   | 85 % |

Im Startkreis liegen also nur kleine und mittlere Asteroiden; große sieht man ab Scanner 3
(2.000). Massive Asteroiden stehen für sich (`MASSIVE`): 3–4 Versuche pro Sektor, jeder
mindestens 1.800 von allen Plätzen, 2.400 von jedem anderen massiven (auch über die Sektorgrenze)
und mit 600 Freiraum, in den kein anderes Objekt kommt. Meist entstehen 1–2 pro Sektor. Auf der
Karte sind große doppelt so groß wie mittlere, massive viermal und mit eigenem Schein.

Die Größen bilden eine Leiter: klein 2.700–4.800, mittel 12.000–21.000, groß 200.000–300.000,
massiv 500.000–800.000 (nur der Titan baut sie ab). Ein großer Asteroid hält 5 Moles etwa zwei
Wochen, 10 Titans zwei Tage beschäftigt. Ein Sektor hat so rund 240 Asteroiden und etwa 9 Mio.
Vorrat, Ziel siehe [Rohstoffplan](./resource-supply-plan.md). Um jeden Platz bleibt Raum für eine
Startertasche (650); Felder, Hintergrund und Wracks halten 800 Abstand (`CLEARANCE_RADIUS`).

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
   (klein/mittel/groß, 5.000–100.000, Inhalt normal/rare/very rare etwa 70/25/5, auch in der
   Startwelt). Außerhalb der Startwelt höchstens ein Wahrzeichen: eine Stationsruine (~9 %,
   ~100.000, 50 % selten), die ihren Umkreis von 1.200 räumt, oder ein Altes Tor (Megastruktur,
   ~2 %, ~400.000),
   dessen Sektor nur 2–3 Felder und halben Hintergrund hat. Wracks sind Asteroiden mit eigener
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

Jeder Punkt, an dem sich vier Sektoren treffen, trägt ein Rare-Feld (`CORNER_FIELD`: Radius 1.100,
10–14 Asteroiden aus dem Ecken-Seed). Ecke `(cx, cy)` ist die linke obere Ecke von Sektor `(cx, cy)`; ihre Sorte folgt einem
Schachbrett:

```text
abs(cx + cy) gerade   -> Kyber
abs(cx + cy) ungerade -> Astatine
```

Damit berührt jeder Sektor, auch in der Startwelt, genau zwei Kyber- und zwei Astatine-Ecken. Das
Feld entsteht aus einem eigenen Ecken-Seed, jedes Viertel liegt in genau einem Sektor und erhält
bis auf einen gleich viele Asteroiden; jeder Sektor übernimmt beim Erzeugen nur sein Viertel. Stationsplätze halten
`RADIUS + SAFE_SPAWN_RADIUS` Abstand zu den Ecken, damit kein Viertel verloren geht. Die andere
seltene Ressource entsteht in einem Ecken-Feld nicht; der Hintergrund besteht nur aus
Grundrohstoffen.

Außerhalb der Ecken liegt Seltenes als Neben- oder Spurenader in Feld-Asteroiden
(`FIELD_SECONDARY_RESOURCES`: Kyber Gewicht 6, Astatine 2 neben je 20 für die Grundrohstoffe); die
Hauptader eines Feldes ist immer ein Grundrohstoff.

Liegen im eigenen Sektor weniger als 30.000 Kyber oder 15.000 Astatine im Umkreis von 3.000
(`SLOT_RARE_MIN`, `SLOT_RARE_RADIUS`, Scanner Stufe 5) eines Platzes, streut der Generator zuletzt
mittlere Asteroiden dieser Sorte dorthin, bis die Menge erreicht ist, außerhalb aller
Startertaschen und Ecken-Felder. Weil die Felder zwischen den Plätzen liegen, bekäme der schwächste
Platz sonst kaum Seltenes. So findet jeder Spieler nach Spectral Analysis genug davon.

Die Resource-Definition markiert Astatine und Kyber als `rare`. Massive Asteroiden dürfen `rare`
Ressourcen nicht als Primär- oder Sekundärader enthalten; als Trace-Ader bleiben sie erlaubt.

Ecken-Felder verwenden eine eigene Größenverteilung (40 % klein, 50 % mittel, 10 % groß) ohne
massive Asteroiden.

## Erschöpfung und Balance

Ein erschöpfter Sektor bleibt bestehen. Stationen und Reisen werden nicht gelöscht. Automatischer
Asteroiden-Nachschub, private Vorkommen und unendliche Reserven sind nicht vorgesehen.

Die aktuelle Baseline schützt folgende Größenordnungen:

- Starterziele liegen ungefähr zwei bis vier Flugminuten entfernt.
- Ein erster voller Mole-Rundlauf dauert ungefähr 12 bis 19 Minuten.
- Drei Mole benötigen für einen kleinen Starterasteroiden ungefähr 2 bis 4,5 Stunden.
- Ein voll belegter Sektor besitzt bei drei Mole je Station ungefähr 80 Tage Referenzvorrat.
- Ziel A: Der faire Anteil pro Platz (jeder Asteroid geteilt durch alle Plätze im Umkreis von
  6.000) trägt jede Station bis Gebäude und Verteidigung 12 und Forschung Tier 1–3, etwa 1,33 Mio.,
  davon 41.000 Kyber. Messen mit `npm run world:report -- --supply`.

Nachschub wird erst geplant, wenn reale Spielstände zeigen, dass Exploration und Kolonisation alte
Standorte nicht ausreichend tragfähig halten. Die kleinste mögliche Rückfalloption wären seltene
neue kleine Basisasteroiden mit erneut endlichem Vorrat.

## Verbindliche Prüfungen

- Derselbe Seed und dieselben Koordinaten erzeugen denselben Sektor.
- Es existiert nur ein aktiver Generatorpfad und ein Sektortyp.
- Eine frische Welt enthält genau die konfigurierte zusammenhängende Sektormenge.
- Jeder Sektor hat 6–8 Plätze mit Raum für eine Startertasche, mindestens 2.200 auseinander.
- Jeder Platz hat mindestens 30.000 Kyber und 15.000 Astatine im Umkreis von 3.000.
- Die Startwelt des Dev-Seeds erreicht Ziel A im Median, Seltenes macht über 6 % des Vorrats aus.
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
