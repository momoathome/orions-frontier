# Umsetzungsplan: Startklar

Status: Alle sechs Scheiben sind umgesetzt (2026-12-25). Offen sind nur die Angaben und die Prüfung der
Rechtstexte unter [Offene Punkte](#offene-punkte). Vorarbeit für den ersten Deploy, Backlog-Punkt 2 im
[Design-Kompass](./design-compass.md#backlog).

## Ziel

Fremde können sich anmelden, ohne dass etwas Grundlegendes fehlt: Ein vergessenes Passwort kostet nicht
den Account, das Konto lässt sich löschen, die Pflichtseiten sind da, ein geteilter Link sieht gut aus,
und wir erfahren von Fehlern, die nur bei Spielern auftreten.

## Ausgangslage vor der Umsetzung

- **Konto:** Es gibt nur Registrieren, Login und `GET /auth/me`. Das Spiel verschickt keine E-Mails.
- **Sitzungen:** Ein JWT gilt sieben Tage und lässt sich nicht einzeln widerrufen. Ein neues Passwort
  würde einen Angreifer also nicht aussperren.
- **Löschen:** Eine Nutzerzeile lässt sich nicht einfach entfernen. `stations.user_id` blockiert es, und
  `combat_missions` hängt per Cascade am Angreifer: Mit ihm verschwänden auch die Kampfberichte seiner
  Gegner und die Daten der [Hall of Fame](./hall-of-fame-plan.md).
- **Rechtliches:** Keine Seite vorhanden. Schriften liegen schon auf dem eigenen Server, Tracking gibt es
  nicht.
- **Auftritt:** `index.html` hat nur einen Titel. Unbekannte Adressen zeigen eine leere Seite.
- **Fehler:** Die API loggt unerwartete Fehler. Fehler im Browser sieht niemand.

## Entscheidungen

| Frage                           | Vorschlag                                                                         |
| ------------------------------- | --------------------------------------------------------------------------------- |
| Wie kommen E-Mails raus?        | SMTP über `nodemailer`, der Anbieter bleibt austauschbar.                         |
| Muss man die E-Mail bestätigen? | Nein, vorerst nicht. Sie dient nur zum Zurücksetzen.                              |
| Was passiert beim Löschen?      | Sofort und endgültig. Stationen verschwinden ohne Trümmer, das Konto wird anonym. |
| Was bleibt übrig?               | Kampfberichte der Gegner, mit „Deleted pilot“ statt des Namens.                   |
| Sprache der Pflichtseiten?      | Deutsch, mit kurzem englischem Hinweis. Das Spiel bleibt englisch.                |
| Wo steht deine Anschrift?       | In Build-Variablen, nicht im Repository. Es ist öffentlich.                       |
| Wohin gehen Browserfehler?      | An die eigene API und in deren Log. Kein Drittanbieter.                           |

## Scheiben

Jede ist für sich fertig und einzeln auslieferbar.

### 1. Passwort ändern und Sitzungen beenden

- Migration `0043`: `users.token_version`, Ganzzahl, Standard 0. Das JWT trägt die Version; fehlt sie,
  gilt 0, damit bestehende Logins weiterlaufen.
- `authenticate` und die Prüfung der WebSocket-Verbindung lehnen eine alte Version ab. Beide lesen den
  Nutzer ohnehin aus der Datenbank. Schon offene Verbindungen fallen beim nächsten Ping, also nach
  höchstens 30 Sekunden.
- `POST /api/me/password` mit altem und neuem Passwort, gleiches Rate-Limit wie der Login. Erhöht die
  Version und gibt ein neues Token zurück: Dieses Gerät bleibt angemeldet, alle anderen nicht.
- Neuer Abschnitt „Account“ in den Einstellungen.
- Das Admin-Konto bekommt sein Passwort bei jedem API-Start aus der Umgebung. Für Admins ist die Funktion
  deshalb gesperrt, mit Hinweis auf `ADMIN_PASSWORD`.

### 2. Passwort vergessen

- `lib/mail.ts` mit einer Funktion zum Senden, dazu `SMTP_URL` und `MAIL_FROM` in `env.ts`,
  `.env.example` und `compose.prod.yaml`. In Produktion Pflicht; lokal landet die Mail im API-Log.
- `POST /api/auth/forgot-password`: antwortet immer gleich und wartet nicht auf den Versand. So verrät
  weder Text noch Dauer, ob es ein Konto gibt. Bots und gesperrte Konten bekommen keine Mail. Höchstens
  drei Mails je Konto und Stunde.
- Der Link enthält ein signiertes Token mit Nutzer und `token_version`, 30 Minuten gültig. Das
  Zurücksetzen erhöht die Version mit einer Bedingung auf die alte, also gilt jeder Link genau einmal,
  ohne eigene Tabelle.
- Dieses Token bekommt einen eigenen, vom `JWT_SECRET` abgeleiteten Schlüssel. Sonst ließe es sich als
  Login-Token benutzen.
- Es steht hinter `#` in der Adresse, damit es in keinem Server-Log auftaucht.
- Seiten `/forgot-password` und `/reset-password` auf Basis von `AuthShell`.
- `known-limit`: Wer sich bei der E-Mail vertippt hat, kann nichts zurücksetzen. Ändern lässt sie sich
  vorerst nur über den Kontakt im Impressum.

### 3. Konto löschen

- `POST /api/me/delete-account` mit Passwort, in einer Transaktion. Zugänglich im Abschnitt „Account“; der Dialog
  nennt, was verloren geht, und verlangt das Passwort.
- **Allianz:** Mitglied raus, eigene Beiträge und Anfragen weg. Ein Gründer übergibt an den dienstältesten
  Offizier, sonst an das dienstälteste Mitglied; ein letztes Mitglied löst die Allianz auf.
- **Stationen:** `destroyStation` für jede, ohne Trümmerfeld. Fremde Flotten, die dort zur Verteidigung
  stehen, schickt der vorhandene Takt in `combat/support.ts` von selbst heim.
- **Reisen:** Angriffe und Transporte im Flug laufen über die vorhandenen Wege aus. Siedler im
  Flug werden gelöscht, sonst gründeten sie eine Station für das gelöschte Konto.
- **Daten:** Nachrichten, Blockierungen, Logbuch, Forschung, Missionen und Warteschlangen werden gelöscht.
  Der Name wird zu „Deleted pilot“ mit Kürzel, die E-Mail zu `<id>@deleted.invalid`, der Passwort-Hash
  unbrauchbar, der Status `inactive`. Nicht `@system.invalid` nehmen, das kennzeichnet Bots;
  `@deleted.invalid` bei der Registrierung sperren.
- **Namen in fremden Logbüchern** stehen dort als fertiger Text und bleiben stehen. Die
  Datenschutzerklärung sagt das und bietet Entfernen auf Anfrage an.
- Der Ablauf braucht Allianz, Nachrichten und Kampf. Er kommt in einen neuen Ordner `account` auf
  Schicht 6, eingetragen in `LAYERS` und `services/README.md`.
- Admin- und Bot-Konten lassen sich so nicht löschen.
- `known-limit`: Wer angegriffen wird, kann dem Gegner durch Löschen die Beute nehmen. Eine Wartefrist
  kommt erst, wenn das jemand ausnutzt.

### 4. Impressum und Datenschutz

- Seiten `/imprint` und `/privacy`, öffentlich, auch für Angemeldete erreichbar. Verlinkt auf der
  Startseite, unter Login und Registrierung und im Account-Menü. Bei der Registrierung steht ein Hinweis
  auf die Datenschutzerklärung.
- Name, Anschrift, Kontakt-E-Mail, Hoster und E-Mail-Anbieter kommen als Build-Variablen über denselben Weg wie `PUBLIC_DOMAIN`.
  Fehlt eine davon, bricht der Produktions-Build ab.
- Die Datenschutzerklärung nennt, was das Spiel wirklich tut:
  - Konto (Name, E-Mail, Passwort-Hash), Spieldaten, Nachrichten, letzter Besuch;
  - Server-Logs mit IP-Adresse und die Fehlerberichte aus Scheibe 6;
  - Login-Token und Einstellungen im `localStorage`, nur technisch nötig. Ein Cookie-Banner ist nach
    meinem Stand deshalb nicht erforderlich;
  - Hoster und E-Mail-Anbieter als Auftragsverarbeiter;
  - Speicherdauer: Backups 14 Tage. Ein gelöschtes Konto steckt so lange noch in den Backups;
  - Rechte der Spieler und die Kontaktadresse, auch für Auskunft und Meldungen von Inhalten.
- **Logs:** Heute begrenzt nur die Größe ihre Dauer (3 × 10 MB). Für eine klare Aussage kürzt der Logger
  die IP-Adresse.
- Ich kann die Texte entwerfen, aber keine Rechtsberatung geben. Vor dem Start sollte sie jemand mit
  Fachwissen prüfen, auch wegen Nachrichten und Allianz-Board (Meldeweg für Inhalte).

### 5. Auftritt

- **Icons:** `favicon.svg` aus der Wortmarke, dazu ein Apple-Touch-Icon mit 180 px.
- **Teilen:** Beschreibung, Open-Graph- und Twitter-Angaben und ein Vorschaubild mit 1.200 × 630 px, aus
  dem vorhandenen Mole-Motiv geschnitten. Die Bildadresse braucht die volle Domain aus dem Build.
- **Titel je Seite** über die Routen, z. B. „Log in · Orion's Frontier“.
- **Tab-Titel im Spiel:** Bei einem Angriff „⚠ 04:12 Incoming attack“, sonst der normale Titel. Die Daten
  liefert `attentionItems` schon. Andere Hinweise bleiben draußen, sonst blinkt der Tab ständig.
- **404-Seite** statt leerer Seite, mit Weg zurück ins Spiel.
- `robots.txt`: heute würde Caddy dafür die App ausliefern.

### 6. Fehlererfassung

- **Browser:** Ein kleines Modul fängt Vue-Fehler, `error` und `unhandledrejection` und schickt Meldung,
  Stack, Route, Version und Browser an `POST /api/client-errors`. Gleiche Fehler nur einmal je Sitzung,
  höchstens zehn. Keine Eingaben, keine Tokens, keine Nutzer-Id; Adressen ohne Query und Hash.
- **API:** Der Endpunkt ist offen, weil auch die Startseite Fehler haben kann. Darum strenge Längen im
  Schema und ein Rate-Limit je IP. Er schreibt eine Log-Zeile mit `clientError: true`.
- **Ansehen:** Ein Befehl in `deploy/README.md` filtert Client- und Serverfehler aus dem Log.
- **Version:** Die Commit-SHA kommt in den Build und ins Log, sonst ist ein Stack nicht zuzuordnen.
- **Nach einem Deploy** fehlen einem offenen Tab die alten Dateien, z. B. die der Karte. Auf
  `vite:preloadError` lädt die Seite einmal neu.
- `known-limit`: Niemand wird aktiv benachrichtigt, und das Log rotiert nach 30 MB. Eine eigene Tabelle
  oder GlitchTip lohnt sich erst, wenn das nicht mehr reicht.

## Reihenfolge

1 → 2 → 3, weil 2 und 3 die Token-Version nutzen. 5 und 6 hängen von nichts ab. 4 kommt zuletzt, weil die
Datenschutzerklärung beschreibt, was 2, 3 und 6 tatsächlich tun.

## Tests

- Integration: altes Token nach Passwortwechsel ungültig, auch am WebSocket; Reset-Link nur einmal
  nutzbar, auch bei zwei gleichzeitigen Anfragen, und nicht als Login-Token; gleiche Antwort für bekannte
  und unbekannte E-Mail.
- Integration Löschen: Berichte des Gegners bleiben, Name und E-Mail sind weg, Gründer wird ersetzt, eine
  verbündete Flotte kommt heim, ein Angriff im Flug wird sauber abgerechnet, zweimal Löschen schadet nicht.
- Unit: Tab-Titel, Begrenzung und Bereinigung der Fehlerberichte.
- Löschen greift in die Spielmechanik ein: dafür `npm run verify`, sonst `npm run check`.

## Offene Punkte

Nur der Betreiber kann sie erledigen. Wo die Werte hingehören, steht in `deploy/README.md`.

1. **E-Mail-Anbieter** und Absenderadresse, samt SPF- und DKIM-Eintrag für die Domain. Ein echter Versand
   ist noch nicht getestet.
2. **Angaben für Impressum und Datenschutz.** Die Anschrift: privat oder über einen Dienst mit
   ladungsfähiger Adresse.
3. **Rechtstexte prüfen lassen**, auch die Namen in fremden Logbüchern und den Meldeweg für Inhalte.

## Nicht enthalten

E-Mail bestätigen oder ändern, Zwei-Faktor, Login über Dritte, Nutzungsbedingungen, Push-Nachrichten,
Statistiken über Spieler und die Installation als App.
