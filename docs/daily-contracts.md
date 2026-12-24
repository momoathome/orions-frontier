# Spec: Tägliche Aufträge

Status: Entwurf vom 2026-12-19, nichts davon ist gebaut. Entschieden am 2026-12-24: Aufträge geben
Rohstoffe, als begrenzte Ausnahme vom Design-Kompass. Backlog-Punkt 5 im
[Design-Kompass](./design-compass.md#backlog). Name im Spiel: **Orion Contracts**.

## Ziel

Jeden Tag ein kleiner Anlass, etwas anderes zu tun als gestern. Der Spieler wählt aus fünf Angeboten
bis zu drei, spielt normal weiter und holt die Belohnung ab. Wer einmal am Abend reinschaut, schafft
das genauso wie jemand, der alle zehn Minuten da ist.

## Kurzantworten

| Frage                                 | Vorschlag                                                         |
| ------------------------------------- | ----------------------------------------------------------------- |
| Rotiert alles alle 24 Stunden?        | Die Angebote ja, um 04:00 UTC. Angenommene Aufträge nicht.        |
| Was wird aus halb erledigten?         | Sie laufen bis zum Ende des Folgetags weiter, also 24–48 Stunden. |
| Bekommt jeder dieselben?              | Nein. Jeder bekommt eigene, passend zu seinem Stand.              |
| Kann ich wählen?                      | Ja, bis zu drei aus fünf, je eines pro Kategorie.                 |
| Von wem kommen sie?                   | Vom Orion Relay, einer uralten automatischen Sendestation.        |
| Was gibt es?                          | Rohstoffe, pro Auftrag etwa 1 bis 1,5 Stunden Einkommen.          |
| Skalieren die Belohnungen?            | Ja, in fünf Stufen nach Influence.                                |
| Anfänger und Spieler mit 4 Stationen? | Gleiche Regeln, andere Ziele, Mengen und Auftragsarten.           |
| Gibt es Influence?                    | Nicht direkt. Sie steigt erst, wenn die Belohnung verbaut wird.   |

## Geschichte

Das **Orion Relay** stammt aus der Zeit, als ein Konsortium die Frontier erschließen wollte. Das
Konsortium ist verschwunden, das Relay sendet weiter. Jeden Tag schreibt es Aufträge aus und bezahlt
mit Frachtdrohnen aus Depots, die niemand je gefunden hat. Ob noch jemand zuhört, weiß keiner.

- Eine Maschine als Auftraggeber erklärt, warum die Aufträge pünktlich kommen, warum alle nach
  denselben Regeln bezahlt werden und warum ihr egal ist, wer gegen wen kämpft.
- Sie passt zu den Ruinen und Superstrukturen auf der Karte und lässt offen, ob das Relay einmal
  selbst ein Ort wird.
- Jeder Auftrag trägt ein bis zwei Sätze in ihrem trockenen Ton, zum Beispiel: „Carbon reserves
  below forecast. Forecast is 212 years old. Deliver anyway.“

## Ablauf

1. **Angebot.** Um 04:00 UTC beginnt ein neuer Auftragstag (05:00 oder 06:00 deutscher Zeit). Jeder
   Spieler bekommt fünf Angebote, eines je Kategorie. Die Uhrzeit liegt nachts, damit kein
   Abendspieler mitten in der Sitzung umplanen muss.
2. **Annehmen.** Bis zu drei pro Auftragstag, kostenlos. Ab jetzt zählt der Fortschritt; was vorher
   fertig war, zählt nicht. Was vorher **begonnen** wurde und danach fertig wird, zählt.
3. **Laufzeit.** Ein angenommener Auftrag endet mit dem **folgenden** Auftragstag. Wer um 20 Uhr
   annimmt, hat bis übermorgen früh Zeit und muss nur einmal am nächsten Abend wiederkommen.
4. **Abholen.** Ein erfüllter Auftrag bleibt nach seinem Ende noch 7 Tage abholbar.
5. **Verfall.** Ein nicht erfüllter Auftrag verschwindet am Ende seiner Laufzeit. Es gibt keine
   Strafe und keine Teilbelohnung. Teilbelohnungen würden die Entscheidung entwerten und das
   Annehmen aller Aufträge immer richtig machen.

Weitere Regeln:

- **Ein offener Auftrag je Kategorie.** Läuft der Bauauftrag von gestern noch, ist das heutige
  Bauangebot gesperrt, bis der alte abgeholt, zurückgegeben oder verfallen ist. So zählt
  dieselbe Handlung nie für zwei Aufträge derselben Art.
- **Zurückgeben** geht jederzeit ohne Strafe. Der Platz des Tages ist trotzdem verbraucht.
- **Nicht angenommene Angebote** verfallen beim Wechsel und sammeln sich nicht an.
- **Keine Serien, kein Wochenbonus, kein Neuwürfeln.** Wer einen Tag fehlt, verliert die Angebote
  dieses Tages und sonst nichts.

## Auftragsarten

Jede Kategorie liefert genau ein Angebot. Das Relay bietet nur an, was der Spieler heute schaffen
kann. Passt in einer Kategorie nichts, gibt es an dem Tag ein Angebot weniger.

| Kategorie        | Auftrag                                                         | Angeboten, wenn                              | Schwere |
| ---------------- | --------------------------------------------------------------- | -------------------------------------------- | ------- |
| **Extraction**   | Menge eines bestimmten Grundrohstoffs fördern                   | immer                                        | normal  |
| **Construction** | 2 Ausbauten abschließen, ab Stufe 4 nur 1                       | immer                                        | normal  |
| **Research**     | 1 Forschungsstufe abschließen                                   | eine Forschung ist möglich                   | normal  |
| **Survey**       | 1 Expedition ans Ziel bringen                                   | Long-Range Survey erforscht                  | schwer  |
|                  | oder: Menge aus Wracks und Trümmern bergen                      | ein Salvager ist vorhanden                   | schwer  |
| **Defense**      | 1 Verteidigungsausbau abschließen                               | immer                                        | normal  |
|                  | oder: 1 Angriff gewinnen, bei dem Verteidiger Schiffe verlieren | eigener Schutz vorbei, Kampfflotte vorhanden | schwer  |

- **„Immer“** heißt: solange etwas ausbaubar ist.
- **Construction** zählt Gebäude und Verteidigung. Ab Stufe 4 genügt einer, weil ein Ausbau auf
  Stufe 15 schon 14–27 Stunden dauert.
- **Jeder Spielstil findet drei.** Kampf, Expedition und Bergung sind nie nötig, um auf drei
  Angebote zu kommen. Den Angriff bietet das Relay deshalb nur an, wenn auch ein Research-Angebot
  dabei ist; sonst kommt der Verteidigungsausbau.
- **Kampf gegen Widerstand.** Ein Angriff auf eine leere Station zählt nicht, sonst wären verlassene
  Stationen der schnellste Auftrag. Schutz und Allianzregeln gelten unverändert.
- **Überschneidung.** Ein Verteidigungsausbau darf für Construction und Defense zugleich zählen.
  Solche Kombinationen zu sehen ist Teil der Auswahl.
- **Später:** Transport zwischen eigenen Stationen (Hin- und Herschicken darf nicht zählen) und
  gemeinsame Allianzaufträge.

### Menge bei Extraction und Bergung

Extraction verlangt etwa **3 Stunden Einkommen der Stufe** in einem Rohstoff, Bergung etwa 2 Stunden
in beliebigen Rohstoffen. Gezählt wird, was im Lager ankommt; was wegen vollem Lager verfällt,
zählt nicht.

## Stufen und Belohnungen

Die Stufe hängt an der Influence bei Erstellung der Angebote. Ziel und Belohnung stehen danach fest.

| Stufe | Influence | Einkommen/h (Annahme) | Extraction | Belohnung normal | Belohnung schwer |
| ----- | --------- | --------------------- | ---------- | ---------------- | ---------------- |
| 1     | unter 300 | 1.000                 | 3.000      | 1.000            | 1.500            |
| 2     | ab 300    | 1.500                 | 4.500      | 1.500            | 2.250            |
| 3     | ab 1.000  | 1.750                 | 5.250      | 1.750            | 2.600            |
| 4     | ab 3.000  | 2.500                 | 7.500      | 2.500            | 3.750            |
| 5     | ab 10.000 | 3.500                 | 10.500     | 3.500            | 5.250            |

**Herkunft der Zahlen.** Aus 13 vorhandenen Playtest-Berichten mit 24 bis 288 Stunden, nur Bots.
Der 168-Stunden-Lauf fehlt, weil sein Bericht keine Influence enthält. Gelieferte Rohstoffe pro Tag im
Median, gemittelt über den ganzen Lauf und eingeordnet nach der Influence am Ende:

| Influence   | Teilnehmer | pro Tag | pro Stunde |
| ----------- | ---------- | ------- | ---------- |
| unter 300   | 63         | 26.100  | 1.090      |
| 300–999     | 137        | 38.300  | 1.600      |
| 1.000–2.999 | 45         | 42.400  | 1.770      |
| 3.000–9.999 | 2          | 63.200  | 2.630      |

- Stufe 4 stützt sich auf zwei Teilnehmer, Stufe 5 ist geschätzt. Auch Spieler
  mit vier oder mehr Stationen kommen nur einmal vor. Vor dem Deploy mit einem langen Playtest prüfen.
- Zwischen der ersten und der dritten Zeile wächst die Influence im Median auf das Zehnfache, das
  Einkommen nur auf das 1,6-Fache. Deshalb feste Stufen statt einer Belohnung, die linear mit der
  Influence wächst.

**Was das bedeutet.** Drei normale Aufträge bringen 3 Stunden Einkommen, also etwa 12 % eines Tages.
Das Höchste sind zwei schwere und ein normaler: 4 Stunden oder 17 %. In Stufe 1 bezahlt ein Auftrag
den größten Teil von Core 3 (1.240), in Stufe 3 etwa ein Achtel von Core 8 (14.900).

**Mischung.** Jedes Angebot zeigt seine Belohnung vorher, in einer von drei Mischungen. Damit
entscheidet auch der eigene Bedarf über die Auswahl:

| Mischung   | Carbon | Titanium | Hydrogenium |
| ---------- | ------ | -------- | ----------- |
| Structural | 55 %   | 35 %     | 10 %        |
| Military   | 25 %   | 50 %     | 25 %        |
| Fuel       | 20 %   | 25 %     | 55 %        |

Keine Schiffe, keine Speedups, keine Premiumwährung. Kyber und Astatine gibt es vorerst nicht, weil
Wracks und Kampf ihre Quelle bleiben sollen.

### Influence

Influence ist die Summe der investierten Rohstoffe geteilt durch 100 und kein Guthaben. Direkte
Punkte würden diese Regel brechen und die Rangliste zu einer Anwesenheitsliste machen. Verbaut ein
Spieler eine Belohnung von 1.000, steigt seine Influence um 10, in Schiffen um 5.

### Verhältnis zum Design-Kompass

Der Kompass sagt: „Kein mechanischer Ertragsbonus fürs Aktivsein.“ Tägliche Aufträge sind ein
kleiner Bonus fürs Vorbeikommen, das lässt sich nicht wegreden. Vertretbar ist er, weil er hart
begrenzt ist: höchstens drei pro Tag, ein Besuch am Tag genügt, mehr Klicken bringt nichts. Die
Ausnahme ist entschieden und steht im [Kompass](./design-compass.md#aktive-spieler).

## Anfänger und große Spieler

- **Freischaltung:** Kapitel 1 der Anfängermissionen abgeholt oder Konto älter als 24 Stunden. So
  konkurrieren die Aufträge nicht mit der ersten Anleitung, und wer die Missionen ausblendet, wird
  nicht ausgesperrt.
- **Neben Kapitel 2:** Beide laufen parallel. Die Anfängermissionen führen, die Aufträge liefern
  Rohstoffe dazu. Dieselbe Forschung darf für beide zählen.
- **Mehrere Stationen:** Fortschritt zählt über alle Stationen zusammen. Es gibt weder mehr Aufträge
  noch einen Faktor je Station, sonst würde Expansion doppelt belohnt. Wer mehr Stationen hat,
  erfüllt leichter und steigt über seine Influence in der Stufe.

## Grenzfälle

| Fall                                 | Verhalten                                                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Lager voll                           | Abholen wird abgelehnt, nichts wird gekappt. 7 Tage Zeit, Platz zu schaffen.                                         |
| Mehrere Stationen                    | Der Spieler wählt beim Abholen die Zielstation, vorausgewählt ist die älteste.                                       |
| Station vernichtet                   | Der Auftrag gehört dem Konto und läuft weiter. Ohne aktive Station kein Abholen.                                     |
| Stufe steigt während eines Auftrags  | Ziel und Belohnung bleiben, erst neue Angebote nutzen die neue Stufe.                                                |
| Influence sinkt durch Flottenverlust | Die nächsten Angebote können eine Stufe tiefer liegen.                                                               |
| Server war beim Ablauf offline       | Es zählt die Fälligkeit der Handlung, nicht der Zeitpunkt der Abrechnung.                                            |
| Angebot passt nicht mehr             | Es bleibt stehen, der Spieler nimmt ein anderes.                                                                     |
| Zweitkonten                          | Je Konto begrenzt. Verschieben zwischen Konten bleibt die offene Frage aus dem [Transportplan](./transport-plan.md). |

**Bots** nutzen denselben Service: Sie nehmen im Entscheidungs-Tick die ersten drei passenden
Angebote ohne Angriff an und holen Erfülltes ab. Sie verfolgen Aufträge nicht als eigenes Ziel. Das
hält den Vergleich mit Spielern fair und liefert Messwerte im Playtest.

## UI

- **Karte „Orion Contracts“** im Lagebild unter der Briefing-Karte: angenommene Aufträge mit
  Fortschritt und Restzeit, darunter „2 of 3 accepted today“.
- **Auftragstafel** als Modal: fünf Angebote mit Text des Relays, Ziel, Belohnung als `CostList` und
  **Accept**. Gesperrte Angebote nennen den Grund. Countdown bis zu den nächsten Angeboten.
- **Show** öffnet das passende Panel, **Claim** bucht, **Return** gibt zurück.
- Ein abholbarer Auftrag erscheint in der Aufmerksamkeitsleiste. Neue Angebote tun das nicht, sonst
  wird aus dem Anlass eine Pflicht.
- Jedes Abholen schreibt einen Logbuch-Eintrag. Keine Toasts.

## Technik

### Daten

Auftragsarten, Stufen, Mischungen und Grenzen liegen als reine Daten in
`packages/game-config/src/contracts.ts`. Neue Tabelle mit Migration und Schema-Export:

```ts
user_contracts(
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  contract_day date not null,          // Auftragstag, Wechsel 04:00 UTC
  category varchar(16) not null,
  kind varchar(32) not null,
  resource_key varchar(32),            // nur Extraction
  target integer not null,
  reward jsonb not null,
  accepted_at timestamp,
  expires_at timestamp,                // beim Annehmen gesetzt
  returned_at timestamp,
  claimed_at timestamp,
  unique (user_id, contract_day, category)
)
```

„Ein offener Auftrag je Kategorie“ lässt sich nicht als eindeutiger Index ausdrücken, weil „offen“ von
der Zeit abhängt. Die Regel prüft der Service beim Annehmen unter der Sperre der Nutzerzeile.

### Service

Neuer Ordner `services/contracts` in **Schicht 6** neben `transport`: Er liest `combat`, `ranking`
und `onboarding` (Schicht 5), und `bot` (Schicht 7) nutzt ihn. Einzutragen in
`.dependency-cruiser.cjs` und im Services-README.

- **Angebote** entstehen beim ersten Lesen des Auftragstags, mit `SeededRng` aus Nutzer-ID und Tag,
  und werden mit `ON CONFLICT DO NOTHING` gespeichert. Kein Zeitjob; wer nicht kommt, erzeugt keine
  Zeilen. Gespeichert wird, weil Stufe und Voraussetzungen sich im Lauf des Tages ändern.
- **Annehmen** sperrt die Nutzerzeile, prüft Tageslimit und offene Kategorie und setzt `accepted_at`
  und `expires_at`.
- **Fortschritt** wird beim Lesen gezählt, im Fenster von `accepted_at` bis `expires_at`.
- **Abholen** prüft den Fortschritt, setzt `claimed_at` nur, wenn es leer ist, und bucht mit
  `creditStationResources`. Die Auftragszeile verhindert doppeltes Auszahlen. Die Nutzerzeile wird
  hier **nicht** gesperrt: `startAttack` sperrt erst die Station, dann die Nutzer, die umgekehrte
  Reihenfolge könnte sich mit ihm verklemmen. Passt nicht alles ins Lager, rollt die Transaktion
  zurück, wie bei den Anfängermissionen.
- Zeit kommt immer aus dem `GameExecutionContext`, damit Playtest und Zeitraffer stimmen.

Für die Stufe braucht `ranking` eine Funktion für die Influence **eines** Spielers; `getRanking` lädt
heute alle.

### Woher der Fortschritt kommt

| Auftrag                            | Quelle                                                                           | Stand                                    |
| ---------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------- |
| Extraction                         | `spacecraft_trips`, `mining_return`, `arrives_at`; Manifest = Gutschrift         | vorhanden, Miner über Schiffstyp filtern |
| Bergung                            | wie Extraction, Salvager                                                         | vorhanden                                |
| Expedition                         | `world_missions`, `arrives_at`                                                   | Zählung mit Zeitfenster ergänzen         |
| Angriff                            | `combat_missions` mit `arrives_at` des **Hinflugs**, `winner`, `defender_losses` | Zählung mit Zeitfenster ergänzen         |
| Ausbauten, Verteidigung, Forschung | `logbook_entries`, Typ und `occurred_at`                                         | siehe unten                              |

**Nicht `resolved_at` nehmen.** Bei der Rückkehr der Flotte überschreibt der Kampf das Feld mit der
Rückkehrzeit. Ein erfüllter Auftrag könnte dadurch aus dem Zeitfenster fallen und wieder offen sein.

**Schwachstelle Logbuch.** Gebäude und Forschung speichern nur ihre aktuelle Stufe, nicht, wann sie
erreicht wurde. Die einzige Historie ist das Logbuch, und das wird nach der abschließenden
Transaktion geschrieben: Ein Absturz genau dazwischen verliert den Eintrag. Für die Anzeige war das
hinnehmbar, für eine Belohnung nicht. Vorschlag: Diese drei Einträge künftig **in** der
abschließenden Transaktion schreiben. Das Logbuch ist je Ereignis eindeutig, doppeltes Schreiben
schadet also nicht. `logbook` liegt in Schicht 1 und ist für `station` erreichbar.

### API

- `GET /me/contracts`: Angebote, offene Aufträge mit Fortschritt, Tageslimit, nächster Wechsel.
- `POST /me/contracts/:id/accept`, `/return`, `/claim` (mit `stationId`).

### Tests

- Unit: Angebote sind für gleiche Eingaben gleich, bieten nur Machbares, und jeder Stand ab der
  Freischaltung bekommt mindestens drei Angebote ohne Kampf, Expedition und Bergung; Stufengrenzen;
  Tageswechsel um 04:00 UTC.
- Integration: gleichzeitiges Abholen zahlt einmal; gleichzeitiges Annehmen überschreitet drei nicht;
  volles Lager rollt zurück; Ereignisse kurz vor und nach dem Ablauf; fremde Aufträge sind weder
  lesbar noch abholbar; Ausbau und Logbuch-Eintrag entstehen gemeinsam.
- Playtest über 72 Stunden mit und ohne Aufträge: Die zweite Station bleibt im Band von 1–2 Tagen,
  und die Aufträge liegen unter 17 % der Förderung.

## Umsetzung in Scheiben

1. **Grundlage:** Logbuch-Einträge in der Transaktion, Influence je Spieler, Zählungen mit
   Zeitfenster.
2. **Erster Schnitt:** Konfiguration, Tabelle, Service, API, Bots. Auftragsarten Extraction,
   Construction, Research und Defense (Ausbau). Das sind vier Angebote und drei Plätze.
3. **Oberfläche:** Karte, Auftragstafel, Texte des Relays.
4. **Playtest** und Zahlen nachziehen.
5. **Zweiter Schnitt:** Expedition, Bergung, Angriff.

Danach, nur bei Bedarf: Transport- und Allianzaufträge, Titel über „Ruhm und Individualität“, das
Relay als Ort auf der Karte.

## Offene Entscheidungen

1. **Name und Geschichte:** Orion Contracts vom Orion Relay, oder Gürtel-Bulletin
   beziehungsweise Frontier-Aufträge.
2. **Angriffsaufträge:** Soll das Relay überhaupt zu Angriffen auf andere Spieler anregen? Der
   Vorschlag ist ja, weil PvP die erste Säule ist, aber erst im zweiten Schnitt.
