# Umsetzungsplan: Hall of Fame und Titel

Status: Entwurf vom 2026-12-24, nichts davon ist gebaut. Erster Teil von Backlog-Punkt 4 („Ruhm und
Individualität“) im [Design-Kompass](./design-compass.md#backlog).

## Ziel

Große Schlachten sollen Geschichten werden, die der ganze Server kennt. Jeder kann nachlesen, wer
wen geschlagen hat, und den Kampf auf der Karte ansehen. Titel zeigen neben dem Namen, wofür jemand
bekannt ist, und lassen sich verlieren.

## Ausgangslage

- Die Daten liegen nicht im Logbuch, dort steht nur Text. Sie liegen in `combat_missions`: Flotte,
  Überlebende, Verluste je Schiffstyp, Sieger. Der Code löscht diese Zeilen nirgends.
- Ein Kampfwert fehlt. Gespeichert ist nur die Zahl verlorener Schiffe, 100 kleine Jäger zählen also
  mehr als 10 große Bomber.
- Den vollen Bericht dürfen nur Beteiligte und ihre Allianz lesen. Für fremde Kämpfe in
  Scannerreichweite gibt es schon eine anonyme Fassung mit groben Flottengrößen (`BattleContact`), und
  die Karte kann sie abspielen (`contactBattle`).
- Position, Name und Besitzer fremder Stationen sind ohnehin öffentlich
  ([Sichtbarkeit](./scanner-visibility.md)).
- `getRanking` berechnet Gebäude, Forschung, Verteidigung und Flotte aller Spieler, zeigt anderen aber
  nur die Summe. Die Aufteilung war früher sichtbar und wurde bewusst entfernt.

## Entscheidungen

| Frage                         | Vorschlag                                                                   |
| ----------------------------- | --------------------------------------------------------------------------- |
| Was macht eine Schlacht groß? | Wert aller zerstörten Schiffe beider Seiten, Baukosten geteilt durch 100.   |
| Welche Listen?                | Letzte 7 Tage und aller Zeiten, je die zehn größten.                        |
| Ab wann öffentlich?           | 24 Stunden nach dem Kampf.                                                  |
| Was wird öffentlich?          | Namen, Tags, Sieger, verlorene Schiffe je Seite, Wert, Zeit, ob vernichtet. |
| Was bleibt geheim?            | Beute, Integrität, Verteidigungswert, Überlebende, genaue Flotten.          |
| Dürfen Zuschauer abspielen?   | Ja, mit groben Flottengrößen. Beteiligte sehen ihren vollen Bericht.        |
| Zählen Bots?                  | Ja, als Bot markiert. Kämpfe nur unter Bots erscheinen nicht.               |
| Wie oft wechseln Titel?       | Einmal am Tag, um 04:00 UTC.                                                |
| Bringen Titel Vorteile?       | Nein, nur Ruhm.                                                             |

**Warum 24 Stunden Abstand:** Sonst wäre die Liste eine Einladung, den geschwächten Verlierer sofort
zu überfallen. Einen Tag später ist die Nachricht noch frisch, der Vorteil aber weg.

**Titel und Geheimhaltung, die wichtigste offene Entscheidung:** Ein Titel für die größte Flotte
verrät, wer vorn liegt. Der Kompass wünscht genau das. Vorschlag: Der Name ist öffentlich, der Wert
nie, und der tägliche Wechsel verhindert, dass man an einem verlorenen Titel sofort eine geschlagene
Flotte erkennt. Wer das zu viel findet, lässt Grand Admiral und Chief Scientist weg; die übrigen Titel
funktionieren ohne sie.

## Die Titel

| Titel               | Für                                                             | Quelle    |
| ------------------- | --------------------------------------------------------------- | --------- |
| **Grand Admiral**   | größte Flotte                                                   | Influence |
| **Chief Scientist** | meiste Forschung                                                | Influence |
| **Master Builder**  | meiste Gebäude und Verteidigung                                 | Influence |
| **Warlord**         | höchster zerstörter Wert als Angreifer in den letzten 7 Tagen   | Kämpfe    |
| **Iron Wall**       | höchster zerstörter Wert als Verteidiger in den letzten 7 Tagen | Kämpfe    |

- Jeder Titel hat einen Inhaber. Bei Gleichstand behält ihn der bisherige, sonst gewinnt das ältere
  Konto. Ohne Wert über null bleibt er frei.
- Warlord und Iron Wall zählen nur, was man dem Gegner zerstört hat, nicht die eigenen Verluste.
  Steht eine verbündete Flotte beim Verteidiger, zählt der Kampf für den Besitzer der Station.
- Hat jemand mehrere Titel, steht neben dem Namen der erste nach der Reihenfolge der Tabelle, alle
  übrigen im Tooltip.
- Alle Namen und Texte im Spiel sind Englisch wie die übrige Oberfläche.

## Scheibe 1: Kampfwert speichern

- `packages/game-config`: `shipsValue(ships)`, Baukosten geteilt durch `INFLUENCE_RESOURCES_PER_POINT`.
  Ohne den halben Flottenanteil der Influence: Hier zählt, was verloren ging.
- Migration `0043`, vier Spalten in `combat_missions`, alle ohne Wert für alte Kämpfe:
  - `attacker_value_lost` und `defender_value_lost`;
  - `attacker_tag` und `defender_tag`, der Allianz-Tag zum Zeitpunkt des Kampfes.
- `resolveOutboundCombat` schreibt alle vier in derselben Transaktion wie das Ergebnis.
- Kampfberichte zeigen den gespeicherten Tag; der `known-limit` in `toReport` entfällt. Für alte Kämpfe
  gilt weiter der heutige Tag, unterschieden am fehlenden Wert.
- Kein Nachrechnen alter Kämpfe: Es gibt noch keinen öffentlichen Server.

**Red/Green:** Integrationstest: Ein Kampf mit Verlusten auf beiden Seiten speichert beide Werte und
Tags. Ein Allianzaustritt danach ändert sie nicht. Eine umgekehrte Flotte speichert keinen Wert.

## Scheibe 2: Hall of Fame lesen

- Modul `combat`, Datei `hall-of-fame.ts`, weil ihm die Tabelle gehört.
- `GET /world/hall-of-fame?period=week|all`, nur angemeldet, höchstens zehn Einträge.
- Bedingungen: Sieger vorhanden, Gesamtwert über null, Ankunft mindestens 24 Stunden her, mindestens ein
  Spieler beteiligt.
- `HallOfFameEntry` in `packages/shared`: Rang, Kampf-Id, Zeit, Sieger, Station vernichtet und je Seite
  Name, Tag, Bot ja/nein, Verluste je Schiffstyp und verlorener Wert. Dazu `mayReadReport` für den
  Knopf aus Scheibe 4.
- Das Schema zählt die Felder einzeln auf und erweitert `CombatReport` nicht. So kann ein neues Feld im
  Bericht nie versehentlich öffentlich werden.

**Red/Green:** API-Test als Unbeteiligter: Der Kampf fehlt nach 23 Stunden und steht nach 25 Stunden in
der Liste. Die Antwort enthält weder Beute, Integrität noch Flottengröße. Reihenfolge nach Wert, nicht
nach Zahl der Schiffe. Bot gegen Bot fehlt.

## Scheibe 3: Reiter „Hall of Fame“

- Dritter Reiter im Fenster „Ranking“ neben Players und Alliances, kein neuer Knopf in der Kopfzeile.
- Umschalter „This week“ und „All time“. Start mit „This week“; ist sie leer, sagt ein Satz, wie man
  hineinkommt.
- Eine Zeile je Schlacht: Rang, Angreifer gegen Verteidiger mit Tags, Sieger hervorgehoben, zerstörter
  Wert, Datum. Aufgeklappt die Verluste beider Seiten mit den Schiffsbildern aus dem Kampfbericht.
- Eigene Schlachten sind markiert wie die eigene Zeile in der Rangliste.

**Prüfung:** Im Browser als Tester. Lange Namen mit Tag dürfen die Zeile nicht sprengen. Der heute
vorhandene Testkampf stammt von vor der Migration und erscheint nicht; für die Ansicht wird ein neuer
erzeugt und in der Entwicklungsdatenbank um einen Tag zurückdatiert.

## Scheibe 4: Schlacht ansehen

- Knopf „Watch“ an jedem Eintrag, dieselbe Wiederholung wie im Kampfbericht.
- **Beteiligte und ihre Allianz** (`mayReadReport`): Der Client lädt den vorhandenen vollen Bericht.
- **Alle anderen:** `GET /world/hall-of-fame/:id/battle` liefert einen `BattleContact` über das
  vorhandene `toContact`. Der Server prüft dieselben Bedingungen wie die Liste, sonst 404.
- `BattlePlayer.startReplay` nimmt künftig einen `VisibleBattle` statt nur eines Berichts. Bericht und
  anonyme Fassung laufen damit durch dieselbe Wiederholung.
- `combatStore.watch` und `BattleReplayBar` folgen. Für Zuschauer zeigt die Leiste Namen und Sieger aus
  dem Eintrag.

Bewusst in Kauf genommen: Zuschauer erfahren die grobe Flottengröße vor und nach dem Kampf und die
grobe Anflugrichtung. Beides ist einen Tag alt, und die Position der Station ist öffentlich.

**Red/Green:** API-Test: Ein Unbeteiligter bekommt die anonyme Fassung ohne Schiffstypen, vor Ablauf der
24 Stunden 404. Vitest: `startReplay` spielt beide Fassungen. Browser: eine Wiederholung als Beteiligter
und eine als Zuschauer, auch bei vernichteter Station.

## Scheibe 5: Titel vergeben

- Tabelle `title_awards`: `title_key`, `day`, `user_id`, Primärschlüssel aus Titel und Tag. Der
  Schlüssel macht die Vergabe höchstens einmalig, auch nach Neustart oder bei zwei Prozessen. „Inhaber
  seit“ ergibt sich aus den Vortagen.
- Modul `ranking` besitzt die Tabelle. Es braucht die Kampfsummen aus `combat`, beide liegen heute in
  Schicht 5. `ranking` rückt deshalb in Schicht 6 neben `transport`; `LAYERS` und die Tabelle in
  `services/README.md` ändern sich mit. Kein anderes Modul importiert `ranking`.
- Die Influence-Berechnung in `getRanking` wird in eine Funktion herausgezogen, die Rangliste und Titel
  gemeinsam nutzen. Keine zweite Rechnung.
- Der Takt in `simulation` vergibt die Titel, sobald nach 04:00 UTC für den Tag noch keine Zeile
  existiert. War der Server über mehrere Tage aus, wird nur der aktuelle Tag vergeben.
- Damit ein Tag ganz ohne Inhaber nicht jede Sekunde neu rechnet, bekommt jeder Titel immer eine Zeile,
  notfalls mit leerem `user_id`.
- Neuer Inhaber: ein Logbucheintrag „You are now Warlord“, beim bisherigen „Warlord passed to …“. Neuer
  Logbuchtyp `title`.

**Red/Green:** Integrationstests: zwei gleichzeitige Vergaben ergeben eine Zeile; Gleichstand behält den
Inhaber; ein Wechsel schreibt zwei Einträge; ohne Kämpfe bleibt Warlord frei; am selben Tag ändert sich
nichts mehr.

## Scheibe 6: Titel zeigen

- `GET /world/titles`: Titel, Inhaber, seit wann. Keine Werte. Der Client lädt die fünf Einträge einmal
  und nach dem täglichen Wechsel neu; so muss keine andere API den Titel mitliefern.
- Kleine Komponente `CommanderTitle` (Name → Titel) an drei Stellen: Rangliste, Panel einer fremden
  Station, Hall of Fame.
- Über der Rangliste eine Zeile mit allen fünf Titeln und Inhabern, ein Klick fährt zur Station.
- Nicht auf der Karte selbst: Dort konkurriert der Text mit Name und Tag.

**Prüfung:** API-Test, dass die Antwort keine Werte enthält. Browser: Spieler ohne, mit einem und mit
mehreren Titeln.

## Reihenfolge und Abschluss

Zwei Lieferungen, die einzeln fertig sind: Scheiben 1 bis 4 die Hall of Fame, Scheiben 5 und 6 die
Titel. Nach jeder Scheibe `npm run check` und der passende Test, am Ende jeder Lieferung
`npm run verify`. Migrationen mit Schema-Export.

## Bekannte Grenzen

- Zwei befreundete Spieler können Schiffe gegeneinander verheizen, um in die Liste zu kommen. Das kostet
  echte Rohstoffe und bringt nur Ruhm. Erst handeln, wenn es passiert.
- Die Wochenliste sortiert ohne eigenen Index. Bei einigen zehntausend Kämpfen kommt einer dazu.

## Nicht in diesem Plan

- Auszeichnungen in Stufen, Spielerprofil, Avatar: der zweite Teil von Backlog-Punkt 4.
- Kopfgeld (Backlog-Punkt 6).
- Hall of Fame für Allianzen oder ganze Kriege.
- Eine öffentliche Startseite mit den größten Schlachten. Die Daten passen dafür, sie braucht aber eine
  API ohne Anmeldung und lohnt sich erst nach dem ersten Deploy.
