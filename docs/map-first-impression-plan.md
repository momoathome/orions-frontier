# Umsetzungsplan: Erster Eindruck der Karte

Status: Scheiben 1 bis 3 und der Einbauweg aus Scheibe 4 sind umgesetzt (2026-12-25). Offen sind nur
noch die elf Bilder. Gehört zu Backlog-Punkt 3 im
[Design-Kompass](./design-compass.md#backlog) und ersetzt für Bilder die Scheibe 6 im
[Weltbild-Plan](./world-features-plan.md).

## Ziel

Wer die Karte zum ersten Mal öffnet, sieht sofort drei Dinge: meine Station, was ich hier abbauen
kann, und dass dort draußen mehr liegt. Heute sieht er vor allem eine dunkle Fläche.

## Ausgangslage

Geprüft im Browser bei etwa 2.560 px Breite mit dem Testkonto:

- **Zoom:** `ZOOM_INITIAL = 0.5` gilt für jede Fenstergröße. Die Station ist etwa 50 px breit, ein
  kleiner Asteroid 10–15 px. Der Scannerkreis füllt die Höhe, sein Inneres ist fast leer.
- **Kontrast:** Der Hintergrund (`0x070b14`), die Station und die Schattenseiten der Asteroiden
  liegen in derselben Helligkeit. Der Rand des Scannerkreises (Deckkraft 0,16) ist kaum zu sehen,
  vom Sternenhimmel sind nur einzelne Punkte erkennbar.
- **Sterne:** Eine getönte Scheibe mit Verlauf (`discTexture`). `star.webp` wird geladen, falls es
  existiert; die Datei gab es nie.
- **Wracks:** Neun Varianten, gezeichnet in `wreck-shape.ts`: Frachter und Ruinen als Vektorformen,
  Superstrukturen als Canvas-Texturen. Trümmer nutzen Asteroidenbilder mit violettem Ton.

## Entscheidungen

| Frage                       | Vorschlag                                                                       |
| --------------------------- | ------------------------------------------------------------------------------- |
| Fester oder passender Zoom? | Passend zum Fenster: 700 Einheiten um die Station sind immer zu sehen.          |
| Woher der Kontrast?         | Dinge heller, nicht der Hintergrund. Der Weltraum bleibt dunkel.                |
| Stern: Bild oder Code?      | Code. Er ist bis 800 Einheiten groß, ein Bild würde beim Heranzoomen unscharf.  |
| Wracks: Bild oder Code?     | Gemalte Bilder. Kantige Schiffsteile mit Material sehen gezeichnet nie gut aus. |
| Wer macht die Bilder?       | Du mit deinem Bild-Tool, Prompts stehen unten. Claude baut sie ein.             |
| Fehlt noch ein Bild?        | Die heutige Zeichnung bleibt für genau diese Variante stehen.                   |

Zum Zoom: `Camera.show` rechnet schon aus, wie viel in ein Fenster passt. Mit 700 Einheiten ergibt
das bei 1.270 px Kartenhöhe Zoom 0,9 und bei 800 px Höhe 0,57. Große Fenster kommen also deutlich
näher heran, kleine kaum. Ab 0,65 beginnen Schiffe als Silhouetten zu erscheinen, der Blick auf die
eigene Station zeigt damit auf großen Fenstern gleich Verkehr. Der Scannerrand liegt dann teilweise
außerhalb; er bleibt mit wenigen Radstufen erreichbar.

Zum Stern: Das weicht vom Wunsch „echtes Bild“ ab. Der Kompass lässt beides zu. Gefällt das Ergebnis
von Scheibe 3 nicht, ist ein Bild mit 1.024 px der Ausweg.

## Scheibe 1: Näherer Start

- `constants.ts`: `START_REACH = 700` ersetzt `ZOOM_INITIAL`.
- `WorldRenderer.mount`: beim ersten Zentrieren auf die Station `camera.show(x, y, START_REACH, 0)`.
  Ein Stationswechsel behält den Zoom, den der Spieler gewählt hat.
- Die E2E-Tests `attack`, `onboarding` und `salvage` rechnen mit dem festen Zoom 0,5 in Pixel um.
  Sie bekommen eine gemeinsame Hilfsfunktion, die den Zoom aus der Kartengröße berechnet.

**Red/Green:** Ein Vitest für `Camera.show`: `START_REACH` passt in ein breites, ein hohes und ein
kleines Fenster und bleibt in den Zoomgrenzen. Die drei E2E-Tests laufen in der Wegwerfwelt von
`npm run time-lapse`, nicht gegen die lokale Entwicklungsdatenbank, weil sie eigene Konten anlegen.

**Fertig, wenn** die Station bei 2.560 px etwa 90 px breit ist und mindestens ein abbaubarer
Asteroid ohne Zoomen im Bild liegt.

## Scheibe 2: Kontrast

Nur Werte und vorhandene Texturen, in dieser Reihenfolge. Nach jedem Punkt ein Vergleichsbild; was
nichts bringt, fliegt wieder raus.

1. **Eigene Station:** weiches cyanfarbenes Leuchten dahinter (`glowTexture`). Sie ist damit
   der hellste ruhige Punkt im Bild.
2. **Gescannte Asteroiden:** schwaches Leuchten in der Farbe ihres wichtigsten Rohstoffs
   (`resourceColor`). Das hebt die dunkle Seite vom Hintergrund ab und sagt gleich, was dort liegt.
3. **Nicht gescannte Asteroiden:** bleiben grau und weich, damit der Unterschied stärker wird.
4. **Scannerrand:** Deckkraft von 0,16 auf etwa 0,35, Füllung unverändert.
5. **Sternenhimmel:** Grundhelligkeit von 0,12 auf etwa 0,25, einige wenige Sterne deutlich heller.
   400 statt 140 Sterne je Sektor; beim Herauszoomen treten sie hinter die Asteroiden zurück.

Das Leuchten verrät nichts Neues: Der Client nimmt nur Rohstoffe, die der Server für gescannte
Asteroiden ohnehin schickt.

**Prüfung:** Vorher/Nachher bei Zoom 0,1, 0,5, 0,9 und 2,0 im Browser. Auswahlrahmen, Routenfarben und
Angriffsringe müssen auf dem neuen Bild klar lesbar bleiben. Bildrate im größten Asteroidenfeld
vorher und nachher messen, denn jedes Leuchten ist ein weiteres Sprite.

## Scheibe 3: Sterne aus Code

- Neue Datei `star-texture.ts`: zeichnet einmal pro Sternklasse eine 384-px-Canvas-Textur aus dem
  vorhandenen `hash`-Rauschen. Oberfläche mit Körnung in zwei Größen, heller Kern, dunklerer Rand,
  zwei bis drei Flecken.
- Farbe kommt in die Textur statt als Tönung: Der Kern ist fast weiß, zum Rand hin satt. Genau das
  fehlt der heutigen Scheibe.
- Korona: ein zweites Bild mit unregelmäßigen Strahlen, das sich gegen den Körper langsam dreht. Es
  ersetzt den runden Verlauf. Pulsieren und Halo bleiben.
- `discTexture`, `setStarTexture` und `_loadStarTexture` entfallen, ebenso die Anfrage nach der
  fehlenden Datei bei jedem Start.

**Red/Green:** Die Rauschfunktion bekommt einen Vitest: gleiche Klasse, gleiche Pixel. Aussehen im
Browser prüfen, alle fünf Klassen bei Zoom 0,1 und 1,5. Gemessen: etwa 15 ms je Klasse, gezeichnet
erst, wenn der erste Stern dieser Klasse auf der Karte erscheint.

## Scheibe 4: Bilder für Wracks und Trümmer

### Einbau

- `map-images.ts` kennt die Dateinamen. Liegt eine Datei im Ordner, nimmt die Karte sie von selbst,
  sonst die heutige Zeichnung. Am Code ist dafür nichts zu ändern.
- Ein Bild wird erst geladen, wenn ein Wrack dieser Variante in Sicht kommt.
- Leuchten, Warnlichter und Bewegung bleiben Code. In den Bildern sind sie deshalb nicht enthalten.
- Trümmer nehmen `debris.webp` ohne violetten Ton.
- Jede Zeichnung, deren Bild da ist, wird danach gelöscht. Sind alle da, entfallen der
  `known-limit`-Kommentar und der Rückfall.

Jedes Bild lässt sich einzeln einbauen, du musst nicht alle auf einmal liefern.

### Dateien

Ablage: `apps/frontend/src/assets/map/`, WebP mit Transparenz. Die bisher geplanten 128 px reichen
nicht, eine Superstruktur ist bei Zoom 1 fast 1.000 px breit.

| Reihenfolge | Datei                      | Motiv                                | Größe    |
| ----------- | -------------------------- | ------------------------------------ | -------- |
| 1           | `freighter-container.webp` | zerbrochener Containerfrachter       | 256 px   |
| 1           | `freighter-tanker.webp`    | Tanker mit aufgerissenen Tanks       | 256 px   |
| 1           | `freighter-bulk.webp`      | Schüttgutfrachter, Rumpf gebrochen   | 256 px   |
| 1           | `debris.webp`              | Trümmerwolke aus Platten und Spanten | 256 px   |
| 2           | `ruin-ring.webp`           | Ringstation, zwei Segmente fehlen    | 512 px   |
| 2           | `ruin-outpost.webp`        | Außenposten in Kreuzform             | 512 px   |
| 2           | `ruin-habitat.webp`        | Spindelhabitat                       | 512 px   |
| 3           | `gate-outer.webp`          | Ancient Gate, äußerer Ring           | 1.024 px |
| 3           | `gate-inner.webp`          | Ancient Gate, innerer Ring           | 1.024 px |
| 3           | `ark.webp`                 | Derelict Ark, langer Rumpf           | 1.024 px |
| 3           | `dyson-fragment.webp`      | gewölbtes Schalenstück mit Paneelen  | 1.024 px |

Frachter zuerst, weil es sie in jedem Startgebiet gibt. Das Tor braucht zwei Dateien, weil sich der
innere Ring dreht; beide müssen genau zentriert sein.

Ziel für die Dateigröße: 256 px bis 30 KB, 512 px bis 80 KB, 1.024 px bis 200 KB.

### Prompts

Vorschlag, noch nicht mit einem Bild-Tool ausprobiert. Am besten zuerst einen Frachter erzeugen, neben
Station und Asteroiden legen und erst dann die übrigen.

Basis, vor jedes Motiv:

> Semi-realistic painted 3D game sprite, seen straight from above, for a dark space strategy map.
> Weathered gunmetal grey hull, crisp silhouette, visible panel lines, soft light from the upper left,
> clear bright rim on the lit edges so it reads on a near-black background. No glow, no lights, no
> stars, no smoke, no text, no ground shadow. Centered, square, transparent background.

Motiv:

- **freighter-container:** „Derelict container freighter snapped in two, rows of cargo containers,
  several drifting loose beside the break.“
- **freighter-tanker:** „Derelict space tanker, four large spherical tanks along a spine, one torn
  open, bent pipes.“
- **freighter-bulk:** „Derelict bulk freighter, wide open cargo holds, hull cracked across the middle,
  dead engine block.“
- **debris:** „Loose cloud of spaceship battle debris: torn hull plates, ribs, a broken engine nozzle,
  no intact ship.“
- **ruin-ring:** „Abandoned ring-shaped space station, two ring segments missing, bent solar wings,
  dark windows.“
- **ruin-outpost:** „Abandoned cross-shaped space outpost, four arms with modules, one arm broken off
  and drifting.“
- **ruin-habitat:** „Abandoned spindle-shaped space habitat, long axis with stacked rings, hull plates
  missing, frame exposed.“
- **gate-outer:** „Colossal ancient alien gate, only the outer ring, broken in two places, heavy
  segmented metal, empty center, perfectly circular.“
- **gate-inner:** „Colossal ancient alien gate, only the thinner inner ring with angular markings,
  empty center, perfectly circular.“
- **ark:** „Colossal derelict generation ship, long armored hull, rows of dark habitat domes, a huge
  breach amidships.“
- **dyson-fragment:** „Colossal curved fragment of a Dyson shell, hexagonal solar panels on a metal
  frame, torn jagged edges.“

**Prüfung:** Vitest für die Zuordnung von Art und Variante zu Datei samt Rückfall. Im Browser jede
Variante über das Admin-Menü suchen und bei Zoom 0,3, 1 und 2 ansehen, gescannt und nicht gescannt.

## Reihenfolge und Abschluss

Scheibe 4 geht mit deinem ersten Bild weiter. Nach jeder Änderung `npm run check`; `npm run verify` ist nicht nötig, weil sich keine Spielregel
ändert. Kein Schema, keine API-Änderung.

## Nicht in diesem Plan

- Planeten, neue Wrackarten, neue Asteroidenbilder.
- Ein neues Stationsbild.
- Kamerafahrt oder Einführungsszene beim ersten Login.
- Einstellungen für Helligkeit oder Startzoom.
