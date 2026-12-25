# Benachrichtigungen außerhalb des Tabs

Status: Umgesetzt für Browser am PC (2026-12-25), alle drei Scheiben. Mit echtem Push geprüft in Chrome und
Edge unter Windows: Spiel im Vordergrund, Hintergrund-Tab, Tab nach dem Neuladen ohne Klick und kein
Spiel-Tab. Offen: Firefox, Chrome und Edge nach dem Beenden des Browsers, und wie die Töne klingen.

## Ziel

Wer das Spiel nicht vor Augen hat, erfährt trotzdem von Angriffen, fertiger Forschung und vollem Lager.
Am Ton erkennt man, worum es geht, ohne hinzusehen.

## Was der Browser erlaubt

- **Web Push** weckt ein kleines Skript des Spiels (Service Worker), auch ohne offenen Tab. Der Browser
  selbst muss laufen.
- **Eigene Töne in einer Benachrichtigung kann kein Browser.** Sie nutzt den Systemton oder bleibt stumm
  (`silent`). Eigene Töne kann nur eine offene Seite des Spiels abspielen, auch im Hintergrund.
- **Ton erst nach einer Eingabe:** Nach dem Laden braucht die Seite meist einen Klick oder Tastendruck,
  bevor sie Ton abspielen darf.
- **Schlafende Tabs:** Chrome kann Hintergrund-Tabs einfrieren oder entladen. Der Service Worker ist davon
  nicht betroffen, deshalb darf die Meldung nie vom Tab abhängen.

Daraus folgt, was der Spieler bekommt:

| Zustand am PC                                 | Benachrichtigung                        | Ton         |
| --------------------------------------------- | --------------------------------------- | ----------- |
| Spiel im Vordergrund                          | keine, das Spiel zeigt es               | eigener Ton |
| Spiel offen, anderer Tab oder anderes Fenster | ja                                      | eigener Ton |
| Spiel offen, Tab schläft oder Ton gesperrt    | ja                                      | Systemton   |
| Kein Tab, Browser läuft                       | ja                                      | Systemton   |
| Browser ganz beendet                          | beim nächsten Start, falls noch aktuell | Systemton   |

Die letzte Zeile lässt sich mit einer Webseite nicht verbessern. Chrome und Edge können nach dem Schließen
des Fensters im Hintergrund weiterlaufen, wenn der Spieler das in den Browser-Einstellungen erlaubt.

## Ein einziger Weg

Der Server schickt jede Meldung immer als Push, egal ob das Spiel offen ist. Der Service Worker
entscheidet dann:

1. Er sucht offene Spielseiten und bittet **eine** davon, den passenden Ton zu spielen. So klingen drei
   offene Tabs nicht dreifach.
2. Die Seite bestätigt, dass der Ton wirklich läuft. Nach 500 ms ohne Bestätigung gilt er als nicht
   gespielt.
3. Hat eine Spielseite den Fokus, zeigt er nichts an. Sonst zeigt er die Benachrichtigung: stumm, wenn der
   eigene Ton lief, sonst mit Systemton.

So gibt es immer genau einen Ton und keinen zweiten Weg über den WebSocket, der abweichen könnte.

## Meldungen und Töne

| Meldung                    | Auslöser im Code                                                                              | Ton                            |
| -------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------ |
| Angriff auf dich           | `startAttack`, dieselbe Stelle wie `incoming_attack`, nur für den Verteidiger                 | **Alarm:** drei drängende Töne |
| Dein Kampf ist entschieden | `combat_resolved`, für Angreifer und Verteidiger                                              | **Kampf:** tiefer Schlag       |
| Forschung fertig           | `research_completed`                                                                          | **Fertig:** heller Aufstieg    |
| Bauplatz frei              | `building_completed` oder `defense_completed`, und danach baut die Station nichts mehr        | **Fertig**                     |
| Lager voll                 | `mining_delivery_completed` bei einem Rohstoff, der nur noch teilweise passte, `storage_full` | **Hinweis:** zwei weiche Töne  |
| Private Nachricht          | dieselbe Stelle wie `message_received`                                                        | **Nachricht:** kurzes Ping     |

- Alle sechs sind einzeln abschaltbar und anfangs an. Einzelne Gebäude und Schiffe melden sich nicht.
- **Lager voll** kommt so nur bei der Lieferung, die das Lager für einen Rohstoff füllt, nicht bei jeder
  weiteren, die verfällt.
- **Keine Flut:** Gleiche Meldungen derselben Station ersetzen sich. Der Ton spielt höchstens einmal je Art
  in zehn Sekunden, der Alarm immer.
- **Verspätetes:** Holt der Server nach einem Ausfall Arbeit nach, meldet er nichts, das älter als eine
  Stunde ist. Eine Angriffswarnung verfällt mit der Ankunft, alles andere nach zwölf Stunden.
- **Klick** öffnet das vorhandene Spielfenster oder ein neues, an der richtigen Stelle: Station,
  Kampfbericht, Forschung oder Unterhaltung.
- Beispiel: „Incoming attack on Frontier Station“, darunter „Lands at 21:40“. Die Uhrzeit rechnet der
  Service Worker in die Zeitzone des Spielers um.

**Woher die Töne kommen:** Kurze, im Browser erzeugte Klänge (Web Audio) statt Dateien. Das kostet keine
Ladezeit und braucht keine Lizenz. Gefallen sie nicht, ersetzen wir sie später durch Dateien, ohne sonst
etwas zu ändern.

## Einstellungen

Eigener Reiter „Notifications“ im Einstellungsfenster, neben „Game“ und „Account“:

- **Hauptschalter** für diesen Browser. Erst dieser Klick löst die Frage des Browsers aus.
- **Je Meldung** ein Schalter und ein Knopf zum Anhören.
- **Lautstärke**, auch ganz aus.
- **„Send test“** schickt eine echte Meldung über den ganzen Weg. Der Dialog sagt danach, ob sie im Browser
  ankam. Kam sie an, war aber nicht zu sehen, nennt er die Windows-Einstellungen „Benachrichtigungen“ und
  „Nicht stören“; das Spiel kann beides nicht selbst erkennen.
- **Blockiert** der Browser die Erlaubnis, steht dort, wo man sie wieder einschaltet. Ein zweites Mal
  fragen darf das Spiel dann nicht.

Alle Einstellungen gelten je Browser.

## Server

- **Neuer Ordner `notifications`** auf Schicht 1, damit Nachrichten, Kampf und Takt ihn erreichen.
  Eintrag in `LAYERS` und `services/README.md`.
- **Tabelle `push_subscriptions`** (Migration `0044`): Nutzer, Endpunkt (eindeutig), zwei Schlüssel des
  Browsers, abgeschaltete Meldungen, Zeitpunkt. Höchstens zehn je Konto.
- **Routen:** öffentlichen Schlüssel lesen, Browser anmelden oder ändern, Test senden. Abmelden
  geschieht im Browser; der Dienst antwortet danach mit 410 und der Server löscht den Eintrag.
- **Versand** mit `web-push`, nach dem Commit und ohne den Spielzug aufzuhalten. Bei einem kurzen Ausfall
  des Dienstes zwei weitere Versuche. Meldet er 404 oder 410, wird der Eintrag gelöscht.
- **Schlüssel:** `VAPID_PUBLIC_KEY` und `VAPID_PRIVATE_KEY`, in Produktion Pflicht. `compose.yaml`
  bringt ein Paar für die lokale Entwicklung mit, das die Produktion ablehnt. Wer sie austauscht, macht alle Anmeldungen ungültig; die Seite meldet sich beim nächsten Laden
  neu an.
- `known-limit`: Stürzt die API genau zwischen Commit und Versand ab, geht diese eine Meldung verloren. Eine
  Ausgangstabelle lohnt sich erst, wenn das auffällt.

## Sicherheit und Datenschutz

- **Adressen prüfen:** Die Endpunkt-Adresse kommt vom Browser, und der Server ruft sie auf. Erlaubt sind nur
  `https` und die bekannten Dienste von Google, Mozilla, Microsoft und Apple. Sonst könnte jemand den Server
  auf interne Adressen loslassen.
- **Abmelden** beendet die Anmeldung dieses Browsers, sonst sieht die nächste Person fremde Meldungen. Meldet
  sich dort ein anderes Konto an, wechselt der Eintrag den Besitzer.
- **Passwort geändert oder zurückgesetzt:** alle Anmeldungen werden ungültig, weil sie wie eine
  Sitzung an der `token_version` hängen. Der eigene Browser meldet sich von
  selbst wieder an.
- **Konto löschen** entfernt sie ebenfalls. Das muss `deleteAccount` selbst tun, weil die Nutzerzeile bleibt.
- Der Inhalt ist verschlüsselt, der Dienst sieht nur Zeitpunkt und Empfängergerät. Private Nachrichten nennen
  den Absender, nicht den Text.
- Die Datenschutzerklärung bekommt einen Absatz zu Push-Diensten.

## Scheiben

### 1. Der ganze Weg mit dem Angriff

Tabelle, Routen, Versand, Service Worker, Hauptschalter, „Send test“, Alarmton mit Bestätigung und Systemton
als Ersatz, Klick zur Station. Dazu Abmelden, Passwortwechsel, Konto löschen und die Datenschutzerklärung.
Danach zeigt sich, ob die Technik trägt.

### 2. Übrige Meldungen und Töne

Die fünf anderen Meldungen mit ihren Tönen, Schalter je Meldung, Anhören, Lautstärke, Schutz vor Flut.

### 3. Spieler dafür gewinnen

Ein einmaliger, wegklickbarer Hinweis in der Übersicht, wenn es sich lohnt: nach dem ersten Angriff oder wenn
die erste lange Forschung startet. Nie direkt beim ersten Besuch.

## Tests

- **Integration:** Nur der Verteidiger bekommt die Angriffswarnung. Abgeschaltete Meldungen gehen nicht raus.
  Fremde Adressen werden abgelehnt. 410 löscht den Eintrag. Abmelden, Passwortwechsel und Konto löschen
  entfernen ihn. Kontowechsel im selben Browser überträgt ihn.
- **Unit:** Welche Ereignisse welche Meldung ergeben, und die Entscheidung des Service Workers für jede Zeile
  der Tabelle oben.
- **Von Hand am PC:** jede Zeile der Tabelle in Chrome, Edge und Firefox unter Windows, jeweils mit echtem
  Push. Das geht schon lokal, denn `localhost` gilt als sicher. Dabei klärt sich auch, wie sich Firefox bei
  geschlossenem Fenster verhält; das ist bisher nicht belegt.

## Bekannte Stolperstellen

- **Brave** schaltet den Push-Dienst von Google ab Werk aus. Die Anmeldung schlägt dann fehl, und das
  Einstellungsfenster muss das sagen.
- **Erste Anmeldung:** In einem frischen Chrome-Profil brauchte Googles Dienst rund 26 Sekunden, Edge eine.
  Das Einstellungsfenster sagt, dass es dauern kann.
- **Private Fenster** erlauben oft gar keine Meldungen.
- **Safari auf dem Mac** verlangt zu jedem Push eine sichtbare Meldung. Die Regel „im Vordergrund keine
  anzeigen“ braucht dort eine Ausnahme. Gehört nicht zum ersten Schritt.

## Nicht enthalten

Handy und Installation als App, Nachtruhe (Windows hat „Nicht stören“), E-Mail, Discord, Meldungen über
Angriffe auf Verbündete, Ambiente und Effekte im Spiel (Backlog-Punkt 12 im
[Design-Kompass](./design-compass.md#backlog)).

## Quellen

- [Töne: Bug-Eintrag bei Mozilla zu eigenen Klängen](https://bugzilla.mozilla.org/show_bug.cgi?id=1105222),
  [Übersicht von Pushpad](https://pushpad.xyz/blog/sound-on-web-push-notifications)
- [Push bei geschlossenem Browser](https://web.dev/articles/push-notifications-faq)
- [Ton erst nach einer Eingabe](https://developer.chrome.com/blog/web-audio-autoplay)
- [Einfrieren von Tabs](https://developer.chrome.com/blog/freezing-on-energy-saver)
