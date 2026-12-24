# Konzept: Meteoritenschauer

Status: Konzept vom 2026-12-24, nichts davon ist gebaut. Backlog-Punkt 7 im
[Design-Kompass](./design-compass.md#backlog).

## Ziel

Ein angekündigtes Ereignis im Sektor: Ein Meteoritenstrom zieht durch und lässt neue Asteroiden
zurück. Er bringt Nachschub in alte Sektoren und gibt allen Nachbarn gleichzeitig einen Grund,
umzuplanen.

## Braucht das Spiel den Nachschub?

Noch nicht sofort. Ein Sektor hält rund 9 Mio. Rohstoffe für meist 6–7 Stationen. In den Playtests
fördert ein Bot im Schnitt 26.000–55.000 pro Tag. Mit 40.000 pro Station reicht ein voller Sektor
rechnerisch **etwa 35 Tage**, bei größeren Flotten kürzer. Gut erreichbare Asteroiden sind früher leer.

Daraus folgt:

- In den ersten Wochen ist der Schauer ein **Ereignis**, danach wird er **Versorgung**.
- Er darf den Verbrauch **nicht ganz ersetzen**. Kolonien und neue Sektoren sollen der eigentliche
  Weg zu mehr Rohstoffen bleiben.
- Er hebt bewusst den Satz aus der [Weltgenerierung](./world-generation.md) auf, dass Asteroiden
  nicht ersetzt werden. Bei der Umsetzung wird der Satz angepasst.

## Ablauf

1. **Ankündigung, 12 Stunden vorher.** Auf der Karte erscheint die Bahn: ein breiter, schwach
   leuchtender Streifen quer durch den Sektor mit Countdown. Zwölf Stunden, damit auch jemand davon
   erfährt, der morgens und abends hineinschaut.
2. **Einschlag, etwa 10 Minuten.** Feuerspuren ziehen über die Bahn. Die Asteroiden entstehen alle
   auf einmal zum angekündigten Zeitpunkt, die Karte blendet sie nacheinander ein.
3. **Ernte.** Ab jetzt sind es normale Asteroiden: abbaubar von jedem Miner, sichtbar nach den
   normalen Scannerregeln, da bis sie leer sind.
4. **Nachglühen.** Einen Tag lang glimmen die neuen Brocken, damit man sie erkennt.

**Kein Schaden.** Der Schauer trifft keine Stationen, keine Schiffe und keine bestehenden
Asteroiden. Verluste, gegen die man nichts tun kann, bestrafen vor allem Spieler, die gerade nicht da
sind.

## Welche Entscheidung entsteht

Nach dem Kompass braucht jede Aktion eine Entscheidung. Hier sind es drei:

- **Umplanen oder bleiben:** Miner vom sicheren, nahen Asteroiden abziehen oder nicht.
- **Vorbereiten:** In den zwölf Stunden Miner bauen, Lager leeren oder den Scanner ausbauen, um die
  Bahn abzudecken.
- **Teilen oder drängeln:** Die Bahn liegt zwischen mehreren Stationen. Wer mehr Miner schickt,
  bekommt mehr. Wer seine Flotte dafür entblößt oder das Lager füllt, wird ein lohnendes Raid-Ziel.

Der Wettbewerb ist wie bisher das gemeinsame Leeren. Asteroiden gehören niemandem, und Kampfschiffe
fliegen weiter nicht dorthin.

## Inhalt

Ein Schauer bringt etwa **800.000 Rohstoffe**, knapp ein Zehntel eines frischen Sektors.

| Teil              | Anzahl | Größe  | je Stück        | Zweck                                       |
| ----------------- | ------ | ------ | --------------- | ------------------------------------------- |
| Streubrocken      | 10–14  | klein  | 2.700–4.800     | schnelle Beute für kleine Flotten           |
| Brocken           | 6–8    | mittel | 12.000–21.000   | lohnt sich für jeden                        |
| **Kernfragmente** | 2–3    | groß   | 200.000–300.000 | der Hauptgewinn, reicht für mehrere Spieler |

- **Grundrohstoffe** überall, je Schauer einer im Schwerpunkt. Die Ankündigung nennt ihn.
- **Seltenes:** Eines der Kernfragmente trägt eine Nebenader aus Kyber oder Astatine. Sie bleibt wie
  überall ohne die passende Forschung unsichtbar.
- **Nur Miner,** keine Salvager. Trümmerfelder, wie im Backlog erwähnt, bleiben Folge von Kämpfen.

## Wo und wie oft

- **Takt:** Jeder bewohnte Sektor bekommt etwa alle 6 Tage einen Schauer. Das sind rund 130.000 am
  Tag, also **die Hälfte** dessen, was ein voller Sektor nach der Rechnung oben verbraucht.
- **Versetzt:** Sektoren haben verschiedene Zeitpunkte, auch zu verschiedenen Tageszeiten. In einer
  Startwelt mit neun bewohnten Sektoren fällt im Schnitt mehr als ein Schauer pro Tag.
- **Erster Schauer** frühestens 3 Tage nach der ersten Station im Sektor. Vorher ist genug da.
- **Unbewohnte Sektoren** bekommen keinen, sonst wächst die Welt ohne Nutzen.
- **Voller Sektor:** Liegt der Vorrat noch über 90 % des ursprünglichen, fällt der Schauer kleiner
  aus, nur Streubrocken und Brocken. So bleibt das Ereignis, ohne den Sektor zu überfüllen.
- **Bahn:** Aus mehreren Kandidaten gewinnt die, die von möglichst vielen Stationen ähnlich weit
  entfernt ist. Kein Brocken liegt näher als 800 an einem Stationsplatz, Kernfragmente nie näher als
  1.600, wie bei der normalen Erzeugung.

## Für jeden Spielstil

| Spielstil       | Was er davon hat                                                                  |
| --------------- | --------------------------------------------------------------------------------- |
| Aktiv           | sofort am Einschlag, nimmt sich die kleinen und nahen Brocken                     |
| Gelegentlich    | sieht die Ankündigung rechtzeitig, plant bei einem Besuch um                      |
| Abends/Morgens  | Kernfragmente halten Tage; wer zwölf Stunden später kommt, findet noch das meiste |
| Anfänger        | kleine Brocken, die eine Mole schafft                                             |
| Viele Stationen | mehr Chancen auf Schauer, aber jeder nur im eigenen Sektor                        |

## Sichtbarkeit

- **Bahn, Zeitpunkt und Schwerpunkt** sind öffentlich für alle, die den Sektor kennen, wie die
  Stationsplätze.
- **Die Brocken** folgen den Asteroidenregeln: Position überall sichtbar, Inhalt nur im Scannerkreis.
- **Meldung:** Wer eine Station im Sektor hat, bekommt einen Logbuch-Eintrag bei Ankündigung und
  Einschlag und einen Eintrag im Lagebild. Kein Fenster, das aufspringt.

## Grenzfälle

| Fall                                          | Verhalten                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| Server beim Einschlag offline                 | Die Asteroiden entstehen beim nächsten Tick, genau einmal                      |
| Station wird während der 12 Stunden gegründet | Die Bahn hält ohnehin Abstand zu allen Plätzen, auch zu freien                 |
| Letzte Station im Sektor vernichtet           | Der angekündigte Schauer findet statt, der nächste nicht                       |
| Bahn trifft vorhandenen Asteroiden            | Der Brocken weicht aus oder entfällt, Abstand 200                              |
| Automatisches Umleiten von Minern             | Findet neue Brocken wie jeden anderen Asteroiden                               |
| Bots                                          | Sehen neue Asteroiden wie Spieler, brauchen im ersten Schnitt keine neue Logik |

## Technik

- **Tabelle** `meteor_showers` mit Sektor, laufender Nummer, Schwerpunkt, Bahn, Ankündigung,
  Einschlag und Abschluss. Eindeutig je Sektor und Nummer, damit derselbe Schauer nie doppelt
  geplant wird. Besitzer ist das Modul `map`. Migration und Schema-Export gehören dazu.
- **Planung** im Welt-Tick: Hat ein bewohnter Sektor keinen offenen Schauer, wird der nächste
  angelegt. Zeitpunkt, Bahn und Inhalt folgen aus Weltseed, Sektor und Nummer. Was vom Zustand
  abhängt, also kleiner oder normaler Schauer, wird bei der Ankündigung festgeschrieben.
- **Einschlag** in einer Transaktion: Zeile sperren, Asteroiden mit dem vorhandenen Generator
  einfügen, abschließen. Zeit immer aus dem Ausführungskontext, damit Zeitraffer und Playtest stimmen.
- **Anzeige:** Bahn und Countdown im `SectorLayer`, Feuerspuren als eigener kleiner Layer.
- **Admin:** „Schauer hier auslösen“ nur in der Entwicklung, neben dem vorhandenen Wrack-Menü.
- **Tests:** gleicher Seed, gleicher Schauer; gleichzeitige Ticks erzeugen ihn einmal; Neustart
  zwischen Ankündigung und Einschlag; Abstände zu Plätzen; unbewohnte Sektoren bleiben leer.
- **Playtest über 14 Tage** mit und ohne Schauer: Vorrat je Sektor, Förderung je Station, Zeitpunkt
  der ersten Kolonie. Sie darf durch die Schauer nicht später kommen.

## Umsetzung in Scheiben

1. **Regeln und Generator:** Bahn und Inhalt als reine Funktion, dazu ein Bericht über viele Seeds.
2. **Tabelle, Planung, Einschlag** mit Integrationstests und Admin-Auslöser.
3. **Karte und Meldungen:** Bahn, Countdown, Feuerspuren, Nachglühen, Logbuch.
4. **Playtest** und Zahlen nachziehen.

Später möglich: ein seltener großer Schauer über mehrere Sektoren mit einem massiven Kernfragment,
oder ein gemeinsames Allianzziel.

## Entscheidungen

Bestätigt am 2026-12-24: Der Schauer richtet **keinen Schaden** an.

## Offene Fragen

1. **Dauerhaft oder flüchtig?** Vorschlag: Die Brocken bleiben, bis sie leer sind. Alternativ
   verglühen Reste nach drei Tagen; das wäre mehr Wettrennen und weniger Nachschub.
2. **Menge:** Ist die Hälfte des Verbrauchs richtig? Weniger drängt stärker zu Kolonien, mehr macht
   alte Sektoren dauerhaft bequem.
