# Umsetzungsplan: Diplomatie im Panel fremder Stationen

Status: umgesetzt. Arbeitsweise, Testbefehle und Commit-Regeln wie im
[Sektor-Plan](./sector-expansion-plan.md#arbeitsweise-red--green--refactor).

## Ziel

Ein Klick auf eine fremde Station zeigt zuerst, **wem sie gehört und was man mit ihm tun kann**. Der
Angriff ist eine Aktion unter mehreren und öffnet ein Modal, in dem man Schiffe und Warp wählt.

## Ausgangslage

- `TargetStationPanel.vue` zeigt Koordinaten, Distanz, Integrität und sofort das Angriffsformular mit
  Prognose, Warp und Startknopf, für Bots und Spieler gleich. Bei Allianzmitgliedern wird daraus das
  Unterstützungsformular.
- Den Besitzer sieht man nicht: `VisibleStation` hat `ownerId`, `ownerType` und `allianceTag`, aber
  keinen Namen.
- Warp ist schon eingebaut (`WarpOption`, erscheint nur mit Warp Drive).
- Alle Allianz-Aktionen gibt es als Route: Einladung (`POST /alliances/:id/invitations` mit
  Spielername), Bewerbung (`POST /alliances/:id/applications`), Diplomatie
  (`POST /alliances/:id/relations`). Dieser Plan bringt sie ins Panel, er ändert keine Spielregel.

## Zielbild

```text
┌ Target station: Quarry-97 ────────────── ✕ ┐
│ [ABC] Commander Nova · Player · At war     │  Besitzer
│ Coordinates   Distance   Integrity         │
│ Last report: Station defense 72, …         │
│                                            │
│ DIPLOMACY                                  │
│ [ Invite to alliance ]                     │  nur passende Aktionen
│                                            │
│ [ Attack ]  (bzw. Send support)            │  Fuß, öffnet das Modal
└────────────────────────────────────────────┘
```

Attack-Modal: Schiffswahl, Siegchance und erwartete Beute, Flugzeit und Warp, Startknopf.

### Welche Aktion wann

| Besitzer der Station                         | Diplomatie                                   | Hauptaktion  |
| -------------------------------------------- | -------------------------------------------- | ------------ |
| Bot                                          | keine (Bots sind in keiner Allianz)          | Attack       |
| Spieler ohne Allianz, ich Gründer/Offizier   | Invite to alliance, bzw. „Invited“           | Attack       |
| Spieler ohne Allianz, sonst                  | keine                                        | Attack       |
| Spieler in anderer Allianz, ich ohne Allianz | Apply to [TAG], bzw. „Applied“               | Attack       |
| Spieler in anderer Allianz, Gründer/Offizier | Pact, NAP oder War; sonst aktuelle Beziehung | Attack       |
| Spieler in anderer Allianz, ich nur Mitglied | nur die aktuelle Beziehung                   | Attack       |
| Mitglied meiner Allianz                      | keine                                        | Send support |

Rechte kommen aus `canAllianceAction` (`manage_requests`, `diplomacy`); der Server prüft sie wie
bisher selbst. Gibt es keine Aktion und keine Beziehung, entfällt der Abschnitt. Pact und NAP lassen
einen Angriff weiter zu ([Allianz-Plan](./alliance-plan.md), Frage 8); das Attack-Modal weist in
einer Zeile darauf hin.

## Scheibe 1: Attack in ein Modal

1. `LaunchFleetModal.vue` in `features/combat/`: Schiffswahl, Prognose, Warp, Senden und
   Fehlermeldung ziehen unverändert aus `TargetStationPanel.vue` um. `allied` schaltet wie heute
   zwischen Angriff und Unterstützung um. Rahmen ist `UiModal`, wie bei `AssignMinersForm`.
2. `TargetStationPanel.vue` behält Kopf, Werte und den letzten Bericht. Im Fuß steht ein Knopf:
   **Attack** (rot) oder **Send support**. Ohne gewählte eigene Station oder ohne bereite
   Kampfschiffe ist er gesperrt und nennt den Grund (UI-Regel R4).
3. Das Modal schließt nach dem Start und meldet `launched` wie bisher. Danach steht im Panel
   „Attack launched.“ Bei einem Fehler bleibt es mit der Auswahl offen.
4. Das Panel bekommt einen Slot `diplomacy` für Scheibe 2.

Prüfung: Frontend-E2E, ein Test: fremde Station anklicken, kein Eingabefeld im Panel, Attack öffnet
das Modal, Angriff startet, Modal schließt. Warp ist darin nur mit Warp Drive sichtbar.

## Scheibe 2: Besitzer zeigen

1. `VisibleStationSchema` bekommt `ownerName`. `listStationsInChunks` liest `users` schon mit; dazu
   kommt nur die Spalte `username`, kein neuer Join. Keine Migration.
2. Der Name ist keine neue Information: `/world/ranking` liefert Namen, Tag und Position jeder
   Station schon heute öffentlich. Eine Zeile in `docs/scanner-visibility.md` ergänzen
   („Name, Besitzer, Position …“).
3. Panel-Kopf: `[TAG] Name`, „Player“ oder „Bot“.

Prüfung: `scanner-visibility.behavior.test.ts`, `ownerName` ist innerhalb und außerhalb der Abdeckung
gesetzt, Integrität bleibt außerhalb `null`.

## Scheibe 3: Diplomatie-Aktionen

1. `StationDiplomacy.vue` in `features/alliance/`, exportiert über `index.ts`. `combat` darf
   `alliance` nicht importieren, weil `alliance` schon `combat` importiert (Zyklus, `npm run check`
   verbietet ihn). `MapView` setzt die Komponente deshalb in den Slot aus Scheibe 1.
2. Welche Aktion gilt, entscheidet eine reine Funktion `stationDiplomacy(...)` nach der Tabelle oben.
   Sie braucht nur Store-Daten: `mine` (Allianz, Rolle, offene Anfragen), `relations` und die
   Station.
3. Einladen nutzt `ownerName`, offene Einladungen kommen aus `mine.requests`. Bewerben und Diplomatie
   brauchen die Allianz-ID zum Tag: aus `store.list`, vorher `refreshList()`. Keine neue Route.
4. War ist sofort aktiv und erst nach 48 Stunden beendbar, deshalb mit Rückfrage. Pact und NAP
   werden nur vorgeschlagen.
5. Ergebnis und Fehler stehen neben dem Knopf, z. B. „Invited, open for 7 days“.

Prüfung: Vitest für `stationDiplomacy` mit jeder Tabellenzeile. Die Rechte der Routen decken die
vorhandenen Integrationstests ab.

## Abschluss

Je Scheibe `npm run check` und ihr Test. Es entsteht keine neue Spielmechanik, `npm run verify` ist
daher nicht nötig.

## Nicht in diesem Plan

- **Nachricht schreiben:** kommt mit den privaten Nachrichten ([Backlog](./design-compass.md#backlog)
  Punkt 5) als weitere Zeile im Diplomatie-Abschnitt. Bis dahin kein gesperrter Knopf.
- Spielerprofil, Blockieren, Adressbuch (Backlog Punkte 5 und 6).
- Angriffsschutz des Ziels vorab anzeigen: `VisibleStation` enthält ihn nicht, der Server lehnt wie
  bisher beim Start ab.
- Diplomatie mit Bots.

## Entscheidungen

1. **War direkt im Panel:** ja, mit Rückfrage.
2. **Pact und NAP blockieren Angriffe nicht**, wie im Allianz-Plan. Das Attack-Modal weist darauf hin.
