# Umsetzungsplan: Private Nachrichten

Status: umgesetzt am 2026-12-03, Entscheidungen siehe [Entscheidungen](#entscheidungen). War Backlog-Punkt 4 im [Design-Kompass](./design-compass.md#backlog). Arbeitsweise, Testbefehle und Commit-Regeln
wie im [Sektor-Plan](./sector-expansion-plan.md#arbeitsweise-red--green--refactor).

## Ziel

Zwei Spieler schreiben einander direkt: absprechen, drohen, verhandeln, sich nach einem Angriff
beschweren. Wer belästigt wird, blockiert den anderen und hört nichts mehr von ihm. Mehr nicht:
keine Gruppen, keine Anhänge, kein Chat in Echtzeit-Optik. Die Allianz hat schon ihre Pinnwand.

## Invarianten

- **Nur die eigenen Gespräche:** Jede Abfrage filtert serverseitig auf
  `sender = ich oder empfänger = ich`. Eine Gesprächsroute nimmt nur das Gegenüber als Parameter,
  eine fremde Unterhaltung lässt sich damit gar nicht adressieren.
- **Blockieren wirkt sofort und vollständig:** Solange A den Spieler B blockiert, sieht A keine
  Nachricht von B (auch keine alten), B im Gesprächsverzeichnis nicht und keinen Ungelesen-Zähler
  dafür. B kann A nicht schreiben. Der Lesefilter macht ein Wettrennen zwischen Senden und
  Blockieren harmlos.
- **Nur Text:** Der Inhalt wird als Text gerendert (Vue-Interpolation), nie als HTML oder Markdown.
- **Kein Spielvorteil:** Nachrichten bewegen keine Ressourcen und erzeugen keine Logbucheinträge.

## Datenmodell

Neues Modul `messages` in Schicht 2 neben `alliance`; es braucht nur `auth` (Namen, Status) und
`lib` (Realtime). Eintrag in `LAYERS` in `.dependency-cruiser.cjs` und in die Tabellen in
`apps/api/src/services/README.md`.

- `direct_messages`: `id`, `sender_id`, `recipient_id` (beide `users`, `on delete cascade`),
  `body` (`varchar(2000)`), `created_at`, `read_at` (null = ungelesen).
  Indizes: `(recipient_id, read_at)` für den Zähler,
  `(least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at)` für Gespräch
  und Verzeichnis.
- `user_blocks`: `blocker_id`, `blocked_id`, `created_at`, Primärschlüssel aus beiden.

Ein Gespräch ist das Paar zweier Spieler, keine eigene Zeile. Das Verzeichnis ist
`DISTINCT ON (least, greatest)` über die neueste Nachricht je Paar. Werte in
`packages/game-config/src/messages.ts` (`MESSAGES.BODY_MAX`, `MESSAGES.KEPT_PER_PAIR`,
`MESSAGES.PAGE`), Typen in `packages/shared/src/messages.ts`. Migration und Schema-Export gehören in
Scheibe 1.

## Scheibe 1: Schreiben und Lesen

Ziel: Ein Spieler schreibt einem anderen, der sieht es im Verzeichnis mit Ungelesen-Zähler und liest
das Gespräch.

- Routen:
  - `GET /me/conversations`: je Gegenüber Name, Vorschau (120 Zeichen), Zeitpunkt, ungelesene
    Anzahl; dazu die Gesamtzahl ungelesener Nachrichten für das Abzeichen.
  - `GET /me/conversations/:userId?before=<iso>`: Nachrichten des Paars, neueste zuerst,
    `MESSAGES.PAGE` pro Seite.
  - `POST /me/conversations/:userId/messages` (`{ body }`): legt eine Nachricht an und liefert sie
    zurück.
  - `POST /me/conversations/:userId/read`: setzt `read_at` für alle ungelesenen Nachrichten des
    Gegenübers an mich. Ein eigener Aufruf, weil ein GET nichts verändern soll.
- Regeln im Service: Text getrimmt, 1 bis `BODY_MAX` Zeichen; nicht an sich selbst; Empfänger muss
  existieren und aktiv sein, sonst `NOT_FOUND`; Bots siehe Entscheidung A.
- Senden in einer Transaktion: Nachricht einfügen, danach ältere Nachrichten des Paars über
  `KEPT_PER_PAIR` löschen (wie `prunePosts` der Pinnwand).
- Realtime: neues Ereignis `message_received` (`{ messageId, fromUserId, fromUsername }`) an den
  Empfänger, nach dem Commit.
- Spam-Schutz: `config.rateLimit` auf der Senderoute mit `keyGenerator` nach Benutzer-ID, Startwert
  20 Nachrichten pro Minute.
- Red (Integration):
  - A schreibt B: B sieht das Gespräch mit 1 ungelesen, nach `read` 0; A sieht 0.
  - C liest `/me/conversations/A` und bekommt ein leeres Gespräch, nie die Nachrichten zwischen A und
    B.
  - An sich selbst, an eine unbekannte ID oder an einen gesperrten Spieler: abgewiesen.
  - Nach `KEPT_PER_PAIR + 1` Nachrichten bleiben `KEPT_PER_PAIR`; die älteste fehlt.

## Scheibe 2: Blockieren

Ziel: Wer belästigt wird, beendet es mit einem Klick.

- Routen: `GET /me/blocks` (ID, Name, seit), `PUT /me/blocks/:userId`, `DELETE /me/blocks/:userId`.
  Beide idempotent.
- Senden prüft in derselben Transaktion, ob der Empfänger den Absender blockiert hat. Fehler siehe
  Entscheidung B.
- Verzeichnis, Gespräch, Zähler und Realtime-Ereignis lassen Nachrichten blockierter Spieler weg.
  Entblocken zeigt die alten Nachrichten wieder; neue aus der Blockzeit gibt es nicht.
- Wer blockiert, darf dem Blockierten weiter schreiben? Siehe Entscheidung C.
- Red (Integration): A blockiert B. B kann A nicht schreiben, A sieht B nicht mehr im Verzeichnis
  und keinen ungelesenen Rest. Nach dem Entblocken ist das alte Gespräch wieder da.

## Scheibe 3: Oberfläche

Ziel: Nachrichten sind von überall erreichbar, wo man einen Spielernamen sieht.

- Neues Feature `apps/frontend/src/features/messages/` mit Store (Verzeichnis, Zähler, offenes
  Gespräch) und `MessagesTab.vue`: links die Gespräche, rechts das offene Gespräch mit Eingabefeld
  und Zeichenzähler; auf dem Handy nacheinander. Öffnet als `UiModal` über `accountModal` in
  `MapView.vue`, wie Logbuch und Allianz.
- Abzeichen mit der ungelesenen Gesamtzahl im `TopHud` neben dem Logbuch. Der Store lädt das
  Verzeichnis beim Start und zählt bei `message_received` hoch; ist das Gespräch offen, lädt er es
  neu und meldet es als gelesen.
- Einstiege mit **Nachricht** an genau drei Stellen: `TargetStationPanel.vue`, die Mitgliederliste
  der Allianz und die Rangliste. Nicht für die eigene Station und nicht für Bots.
- **Blockieren** und **Entblocken** im Kopf des Gesprächs; die Liste der Blockierten in den
  Einstellungen neben `OnboardingSetting`.
- Leer- und Fehlerzustände: kein Gespräch, Empfänger blockiert, Rate-Limit („Too many messages,
  try again in a minute“).
- Test (Vitest): Der Store zählt bei `message_received` hoch und setzt beim Öffnen des Gesprächs
  auf 0.

## Scheibe 4: Abschluss

- `npm run verify`, dazu Sichtprüfung im Browser mit zwei Konten: Schreiben, Abzeichen in Echtzeit,
  Blockieren.
- Backlog-Punkt 4 aus dem Design-Kompass streichen, Status dieses Plans auf „umgesetzt“.

## Entscheidungen

Bestätigt am 2026-12-03.

- **A. Bots:** Nachrichten an Bots sind gesperrt, der Knopf fehlt bei Bots. Grund: Bots sind auf
  der Karte schon als Bot gekennzeichnet und antworten nie; eine Nachricht ins Leere fühlt sich wie
  ein Fehler an.
- **B. Blockiert, was sieht der Absender?** Eine klare Meldung „This player does not accept your
  messages“ statt stillem Verschlucken. Grund: Stilles Verschlucken lässt den Absender rätseln und
  weiterschreiben; offen sagen ist ehrlicher und beendet es schneller.
- **C. Schreiben an jemanden, den man selbst blockiert:** gesperrt mit Hinweis „Unblock to reply“.
  Sonst könnte man provozieren, ohne die Antwort sehen zu müssen.
- **D. Aufbewahrung:** die neuesten 500 Nachrichten je Paar, kein Löschen einzelner Nachrichten
  oder ganzer Gespräche im ersten Schnitt.
- **E. Neue Gespräche begrenzen:** kein eigenes Limit, nur das Rate-Limit pro Minute. Ein Limit pro
  Tag für neue Gesprächspartner erst, wenn Massen-Anschreiben auffällt.

## Nicht in diesem Plan

- Gruppen- und Allianzchats (die Allianz hat die Pinnwand), Anhänge, Bearbeiten, Suche.
- Melden und Moderation durch Admins: kommt mit dem Admin-Panel (Backlog 1), wenn nötig.
- Lesebestätigung für den Absender und Tipp-Anzeige.
- Klickbare Spielernamen überall (Adressbuch-Idee im Backlog unter „Später“).
