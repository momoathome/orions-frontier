# Umsetzungsplan: Allianzen

Status: Plan, Entscheidungen bestätigt am 2026-11-30 (siehe [Entscheidungen](#entscheidungen)).
Deckt die Backlog-Punkte 7 (Allianzen) und 8 (Diplomatie) im
[Design-Kompass](./design-compass.md#backlog) ab. Arbeitsweise, Testbefehle und Commit-Regeln wie im
[Sektor-Plan](./sector-expansion-plan.md#arbeitsweise-red--green--refactor).

## Ziel

Spieler schließen sich zusammen, um sich gegenseitig zu warnen, zu verteidigen und gemeinsam
Gebiet zu halten. Die Allianz ist kein zweites Wirtschaftssystem, sondern eine soziale Schicht über
dem vorhandenen Kampf: Sie macht Kriege größer, lesbarer und persönlicher. Das passt zur ersten
Säule (Territorium und Vernichtung) und zur dritten (jeder Spielstil zählt): Wer nur abends
reinschaut, überlebt, weil aktive Verbündete reagieren.

## Vorbilder

| Spiel         | Was es gut macht                                                                                                                                                                                                                                                                                                     | Was wir nicht übernehmen                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Die Stämme    | Kleine Stämme (je Welt 25–40 Mitglieder), vorgefertigte Rollen (Herzog, Diplomat, Forenmoderator) mit Rechten, internes Forum, Unterstützungstruppen in Dörfern von Mitgliedern, Diplomatie als Liste (Verbündet, NAP, Feind) ohne harte Regelwirkung. Soziale Tiefe entsteht aus Fakes, Spionen und Absprachen.     | Frei konfigurierbare Rechtematrix; Stammesgründer-Probleme bei Inaktivität (Support überträgt nichts). |
| Travian       | Allianz bis 60 Spieler, Botschaft als Voraussetzung, Bündnis (max. 3 Allianzen) und NAP (max. 3), Allianzboni durch Rohstoffspenden (4 Arten, je 5 Stufen).                                                                                                                                                          | Botschaftsgebäude, Spenden-Boni (zweites Wirtschaftssystem, belohnt Größe).                            |
| OGame         | AKS: Flotten mehrerer Spieler greifen gemeinsam an oder halten sich zur Verteidigung bei Verbündeten; Halten kostet Treibstoff, Rückruf erstattet ihn nicht. Allianzdepot versorgt gehaltene Flotten. Allianzklassen mit Boni.                                                                                       | Gemeinsamer Angriff im ersten Wurf, Allianzklassen, Depot.                                             |
| Void Pioneers | Allianz-Tag `[TAG]` vor jedem Namen (Ranglisten, Hall of Fame, Titel), Allianz-Rundschreiben, Diplomatiestatus Krieg hebt die Bashregel auf, strenges Push-Verbot für Ressourcen, Hall of Fame der größten Schlachten, Kopfgeld, Titel. Verbot externer Tools, die einer Allianz einen Echtzeit-Vorteil verschaffen. | Bashregel als Zähler (wir haben keine, siehe Frage 9).                                                 |

Quellen: [Void Pioneers, Spielregeln](https://void-pioneers.de/regeln) und Startseite;
[InnoGames-Support zu Stammesrechten](https://support.innogames.com/kb/TribalWars/en_DK/1207);
[Die-Stämme-Welteinstellungen](https://de251.die-staemme.de/page/settings);
[Travian: Allianz, Bündnis und NAP](https://support.travian.com/de/articles/84-allianz-bundnis-and-nap);
[OGame-Wiki: AKS](https://ogame.fandom.com/wiki/ACS). Das Allianzmenü von Void Pioneers ist ohne
Login nicht einsehbar.

## Leitfragen: Was macht ein gutes Allianzsystem aus?

Jede Frage mit unserer Antwort. Die bestätigten Grundsatzentscheidungen stehen zusätzlich unter
[Entscheidungen](#entscheidungen).

**1. Welches Spielerproblem löst die Allianz?**
Heute ist jeder allein gegen Bots und Spieler. Wer offline ist, verliert Stationen. Die Allianz löst
drei Probleme: Ich erfahre rechtzeitig von einer Gefahr, jemand kann mir helfen, und mein Sieg wird
gesehen. Alles im Plan muss auf eins davon einzahlen.

**2. Was bekommt ein Mitglied, das ein Einzelspieler nicht hat?**
Information und Hilfe, keine Zahlenboni. Konkret: eingehende Angriffe auf Mitglieder sehen, geteilte
Kampfberichte, Flotten zur Verteidigung bei Verbündeten stationieren, Schutz vor Angriffen aus der
eigenen Allianz und zum Schluss das gemeinsame Radar, der stärkste Vorteil. Keine Produktions-, Forschungs- oder Kampfboni: Die würden große Allianzen doppelt
stärken und Einzelspieler zwingen beizutreten.

**3. Wie verhindern wir, dass eine Riesenallianz den Server erstickt?**
Mitgliedergrenze als Wert in `game-config` (mindestens 20, vielleicht später ohne Grenze, siehe
Entscheidung A), Bündnisse ohne Regelwirkung, keine Boni nach Größe. Die Allianzrangliste zeigt neben der Summe den Durchschnitt pro Mitglied, damit kleine
starke Allianzen sichtbar werden. Erfahrung aus Travian und Foren: Wachsende Grenzen und Bündnisse
mit Regelwirkung führen zu Blobs.

**4. Wie kommt man rein, und wer entscheidet?**
Bewerbung des Spielers oder Einladung der Allianz; angenommen wird von Gründer oder Offizier. Pro
Spieler höchstens eine offene Bewerbung und eine Mitgliedschaft. Einladungen und Bewerbungen
verfallen nach 7 Tagen.

**5. Wie viel Verwaltung braucht es?**
Drei feste Ränge statt einer Rechtematrix:

| Recht                                    | Gründer | Offizier | Mitglied |
| ---------------------------------------- | :-----: | :------: | :------: |
| Bewerbungen annehmen, Spieler einladen   |    ✓    |    ✓     |          |
| Mitglieder entfernen (keine Offiziere)   |    ✓    |    ✓     |          |
| Offiziere ernennen und entfernen         |    ✓    |          |          |
| Profil, Beschreibung, Rundschreiben      |    ✓    |    ✓     |          |
| Diplomatie                               |    ✓    |    ✓     |          |
| Gründerrolle übergeben, Allianz auflösen |    ✓    |          |          |
| Pinnwand lesen und schreiben, austreten  |    ✓    |    ✓     |    ✓     |

Eine Rechtematrix kommt erst, wenn Spieler nachweislich mehr Abstufung brauchen.

**6. Was passiert, wenn der Gründer verschwindet?**
Die Stämme zeigt das Problem: Ein inaktiver Herzog blockiert den Stamm. Bei uns geht die Gründerrolle
nach 14 Tagen ohne Login automatisch an den dienstältesten Offizier, sonst an das dienstälteste
Mitglied. Tritt der Gründer aus, muss er vorher übergeben; das letzte Mitglied löst die Allianz beim
Austritt auf.

**7. Wie verhindern wir Missbrauch durch Wechseln?**
Nach Austritt oder Rauswurf 24 Stunden Sperre für einen neuen Beitritt. Sonst springt man in eine
Allianz, liest Berichte und eingehende Angriffe mit und geht wieder. Geteilte Daten gelten nur für
aktuelle Mitglieder und filtert der Server bei jeder Anfrage nach der heutigen Mitgliedschaft.

**8. Dürfen Mitglieder einander angreifen?**
Nein. `startAttack` lehnt Ziele aus der eigenen Allianz ab, Bots eingeschlossen, weil sie denselben
Service nutzen. Ein Angriff, der schon fliegt, wenn beide Spieler in dieselbe Allianz kommen, dreht
bei Ankunft ohne Kampf ab. Bündnis und NAP bleiben Etiketten wie bei den Stämmen: Wer sie bricht,
bricht ein Wort, keine Regel. Das hält den Code klein und die Diplomatie spannend.

**9. Was bewirkt Krieg?**
Krieg ist eine öffentliche Erklärung mit Ziel und Zähler, keine Regeländerung: Die Karte färbt
feindliche Stationen ein, und beide Allianzen sehen einen Kriegsstand (vernichtete Influence,
gesenkte Integrität, Siege). Bei Void Pioneers hebt Krieg die Bashregel auf; wir haben keine
Bashregel, also gibt es nichts aufzuheben. Bekommen wir eine, ist Krieg die natürliche Ausnahme.

**10. Wie sieht man Allianzen in der Welt?**
Der Tag `[ABC]` (2–5 Zeichen) steht überall vor dem Spielernamen: Karte, Rangliste, Kampfbericht,
Logbuch, Spielerprofil. Die Karte färbt Stationsnamen nach Beziehung: eigen, Allianz, verbündet,
Feind, neutral. Damit erfüllt die Allianz die Regel „sichtbares Ergebnis“.

**11. Wie unterstützt die Allianz alle Spielstile?**
Der Abendspieler profitiert von der Verteidigung durch Verbündete und vom gemeinsamen Lagebild, der
Aktive vom Organisieren. Unterstützungsflotten verteidigen ohne Zutun des Besitzers. Keine Pflicht
zur Anwesenheit, keine täglichen Allianzaufgaben.

**12. Wie kommunizieren Mitglieder?**
Erst eine Pinnwand pro Allianz (persistiert, neueste 200 Beiträge) und ein Rundschreiben ins Logbuch
aller Mitglieder. Kein Chat in Echtzeit im ersten Schritt; die Pinnwand bekommt aber WebSocket-Pushes
über den vorhandenen `publishUserEvent`. Private Nachrichten (Backlog 6) sind ein eigener Plan.

**13. Gibt es Ressourcen zwischen Spielern?**
Nein, auch nicht in der Allianz. Heute gibt es keinen Transport zwischen Spielern
(`trip_purpose` kennt nur Mining, Kampf und Umzug). Ressourcen zu verschieben öffnet Pushen über
Zweitaccounts, das Void Pioneers mit Regeln und Moderation bekämpfen muss. Hilfe läuft über Schiffe,
nicht über Rohstoffe.

**14. Was machen Bots?**
Bots nutzen dieselben Services, also gilt der Angriffsschutz in der Allianz für sie automatisch.
Bots gründen vorerst keine Allianzen und treten keiner bei (Entscheidung C). Sie bewerten Allianzen nur über die vorhandene Feindseligkeit (`calculateHostility`), etwa
als Vergeltung gegen die Allianz eines Angreifers.

**15. Woran merken wir, dass es funktioniert?**
Im Playtest: Anteil der aktiven Spieler in Allianzen, Zahl der Unterstützungsflotten, Anteil der
Angriffe, die durch Verbündete abgewehrt werden, und ob die größte Allianz unter einem Drittel der
aktiven Spieler bleibt.

## Invarianten

- PostgreSQL ist die Quelle. Ein Spieler hat höchstens eine Mitgliedschaft
  (`alliance_members.user_id` ist Primärschlüssel). Beitritt sperrt die Allianzzeile
  (`for update`) und zählt die Mitglieder in derselben Transaktion; die Grenze kann auch bei
  gleichzeitigen Annahmen nicht überschritten werden.
- Rechte prüft der Server bei jeder Aktion neu nach der aktuellen Rolle.
- Geteilte Information (eingehende Angriffe, Berichte, Pinnwand) filtert der Server nach der
  aktuellen Mitgliedschaft. Ein Rauswurf entzieht den Zugriff sofort, auch über bekannte UUIDs
  (`NOT_FOUND`, wie bei Scanner-Sichtbarkeit).
- Bots gehen durch dieselben Services und Rechte.
- Zeitliche Regeln (Verfall von Bewerbungen, Gründerübergabe, Beitrittssperre) werden beim Lesen
  oder bei der nächsten Aktion ausgewertet, nicht per Tick. Die Gründerübergabe läuft über die
  vorhandene Fälligkeitsabfrage und ist idempotent.

## Datenmodell

Neue Tabellen in `apps/api/src/lib/db/schema/alliances.ts`, Migration mit der nächsten freien
Nummer (heute `0033`), Schema-Export.

```text
alliances            id, tag, name, description, created_at
                     unique lower(tag), unique lower(name)
alliance_members     user_id PK → users, alliance_id → alliances, role founder|officer|member,
                     joined_at; index (alliance_id)
alliance_requests    id, alliance_id, user_id, kind application|invitation, message,
                     created_at, expires_at; unique (alliance_id, user_id)
users                + alliance_left_at (für die Beitrittssperre)
```

Später, je Scheibe: `alliance_posts` (Scheibe 2), `station_garrisons` (Scheibe 4),
`alliance_relations` (Scheibe 5),
`alliances.coverage_version` (Scheibe 6).

Services: neuer Ordner `apps/api/src/services/alliance/` nach
`apps/api/src/services/README.md`. Typen in `packages/shared/src/alliance.ts`, Werte (Grenze,
Fristen, Tag-Länge) in `packages/game-config`.

## Scheibe 1: Allianz-Kern

Ziel: Spieler können eine Allianz gründen, beitreten, verwalten und verlassen; der Tag ist überall
sichtbar; Mitglieder greifen einander nicht an.

**1.1 Gründen und Profil**

- Red (Integration): Gründen legt Allianz und Gründer-Mitgliedschaft in einer Transaktion an. Tag und
  Name sind ohne Groß- und Kleinschreibung eindeutig. Wer schon Mitglied ist oder in der
  Beitrittssperre steckt, wird abgewiesen.
- Routen: `GET /alliances`, `POST /alliances`, `GET /alliances/:id` (öffentliches Profil mit
  Mitgliederliste und Rang), `PATCH /alliances/:id` (Tag, Name, Beschreibung),
  `DELETE /alliances/:id` (auflösen). Influence pro Mitglied kommt mit Scheibe 3: `ranking` liegt
  in Schicht 5, `alliance` in Schicht 2.

**1.2 Bewerbung und Einladung**

- Red (Integration): Zwei Offiziere nehmen gleichzeitig die letzte freie Stelle an; genau einer
  gewinnt, der andere bekommt einen Fehler. Annehmen löscht alle anderen offenen Anfragen des
  Spielers.
- Red: Abgelaufene Anfragen lassen sich nicht annehmen und erscheinen nicht mehr.
- Routen: `POST /alliances/:id/applications`, `POST /alliances/:id/invitations` (per Spielername),
  `POST /alliance-requests/:id/accept`, `DELETE /alliance-requests/:id` (ablehnen, zurückziehen),
  `GET /me/alliance` (Mitgliedschaft, Rang, offene Anfragen, Beitrittssperre).
- Rang und Austritt: `PATCH /alliances/:id/members/:userId` (`role: founder` übergibt),
  `DELETE /alliances/:id/members/:userId` (eigene ID tritt aus, fremde wirft raus).

**1.3 Ränge, Rauswurf, Austritt, Übergabe**

- Red (Unit/Integration): die Rechtetabelle aus Frage 5 als eine Funktion
  `canAllianceAction(role, action, targetRole)`; Integrationstests für Rauswurf durch Offizier, Offizier gegen Offizier
  abgewiesen, Gründer kann ohne Übergabe nicht austreten, letztes Mitglied löst auf.
- Red: Gründer 14 Tage ohne Login → beim nächsten Lesen der Allianz übernimmt der dienstälteste
  Offizier. Zweimal gleichzeitig ausgewertet ergibt genau eine Übergabe.
- „Ohne Login“ misst `users.last_seen_at`, das `authenticate` höchstens alle 10 Minuten schreibt.
  Nachfolger ist der dienstälteste aktive Offizier, sonst das dienstälteste aktive Mitglied; ist
  niemand aktiv, bleibt der Gründer.

**1.4 Kein Angriff in der eigenen Allianz**

- Red (Integration): `startAttack` auf ein Mitglied der eigenen Allianz wird abgewiesen, Prognose
  ebenso. Ein fliegender Angriff, dessen Spieler inzwischen in einer Allianz sind, dreht bei Ankunft
  ohne Kampf ab und erzeugt einen Logbucheintrag.
- Green: Prüfung in `lockUsersAndCheckProtection` neben dem Angriffsschutz, damit Spieler und Bots
  sie teilen.

**1.5 Tag überall**

- `RankingEntry`, Stationsliste der Karte, Kampfbericht und Spielerprofil bekommen
  `allianceTag: string | null`. Eine Abfrage pro Liste, kein N+1.
- Frontend: Allianzseite (Profil, Mitglieder, Anfragen) als Fenster aus der oberen Leiste.
  Stationsnamen auf der Karte in der Farbe der Beziehung (eigen, Allianz, neutral).
- Logbuch: beigetreten, ausgetreten, entfernt, Rang geändert, Gründer übergeben.

## Scheibe 2: Gemeinsames Lagebild

Ziel: Mitglieder wissen, was ihren Verbündeten passiert. Das ist der größte Nutzen bei wenig Code.

- **Eingehende Angriffe auf Mitglieder:** Alle Mitglieder sehen Ziel, Ankunftszeit und Angreifer
  (wenn der Verteidiger ihn kennt, also mit Signature Analysis) in einer Allianzliste und als
  Markierung auf der Karte. Gleiche Felder wie beim Verteidiger, nicht mehr.
  `docs/scanner-visibility.md` bekommt dafür eine Zeile.
- **Geteilte Kampfberichte:** Berichte, in denen ein Mitglied Angreifer oder Verteidiger ist, sind
  für alle aktuellen Mitglieder lesbar, aber nur aus der Zeit der eigenen Mitgliedschaft
  (`report.created_at >= joined_at`).
- **Pinnwand:** `alliance_posts` (id, alliance_id, user_id, body bis 2.000 Zeichen, created_at),
  neueste 200 bleiben. Offiziere löschen fremde Beiträge. Rundschreiben als Logbucheintrag an alle
  Mitglieder, höchstens eines pro Stunde.
- Red (Integration): Ein entferntes Mitglied bekommt für Bericht, Angriff und Pinnwand sofort
  `NOT_FOUND`. Ein neues Mitglied sieht keine Berichte aus der Zeit davor.

## Scheibe 3: Allianzrangliste

- `getRanking` gruppiert dieselbe Influence nach Allianz: Summe, Mitglieder, Durchschnitt.
  Sortiert nach Summe, Durchschnitt als eigene Spalte.
- Später zusammen mit Backlog 9 (Ruhm): Hall of Fame zeigt den Tag, größte Schlacht zwischen
  Allianzen.

## Scheibe 4: Verteidigung bei Verbündeten

Ziel: Ein Spieler schickt Kampfschiffe zu einem Mitglied; sie verteidigen dort, bis er sie
zurückruft.

- Neuer Reisezweck `support` und `support_return`. Eine Zeile in `station_garrisons`
  (owner_user_id, home_station_id, host_station_id, fleet, status outbound|stationed|returning,
  trip_id) begleitet die Flotte vom Start bis zur Landung zu Hause. Die Schiffe bleiben in den
  Flottenzeilen der Heimatstation gesperrt (`locked_amount`), wie bei einem Angriff.
- Umgesetzt: `POST /stations/:stationId/support`, `GET /me/garrisons`,
  `POST /garrisons/:id/recall`; Zielpanel zeigt bei Mitgliedern „Send support“, der
  Verteidigungstab Garnisonen mit Rückruf. Fällt die Heimatstation, zieht die Garnison auf die
  nächste eigene Station um; fällt der Gastgeber, fliegt sie heim.
- Kampf: Verteidigungskraft = Station + angedockte Schiffe + stationierte Schiffe, jeweils mit der
  Forschung des Besitzers. Verluste treffen stationierte Schiffe anteilig wie angedockte. Heute zählt
  die Verteidigung eines Schiffs „nur zu Hause“; das wird zu „zu Hause oder stationiert“.
- Rückruf jederzeit, Rückflug mit normaler Reisezeit. Verlässt ein Spieler die Allianz oder wird
  entfernt, fliegen seine stationierten Schiffe automatisch heim (idempotent über die
  Fälligkeitsabfrage).
- Stationierte Schiffe zählen nicht zur Crew und zum Hangar des Gastgebers, aber zur Influence
  ihres Besitzers.
- Kosten: keine Haltekosten, nur ein Warp beim Abflug kostet Hydrogenium. `known-limit:`
  Stundenkosten fürs Stationieren erst, wenn Garnisonen sich als zu billig erweisen.
- Red (Integration): Angriff auf eine Station mit Garnison; Verluste korrekt auf Gastgeber und
  Unterstützer verteilt; beide bekommen den Bericht. Zweiter Test: Austritt während des Hinflugs,
  die Flotte kehrt ohne Kampf um.
- Bots: Ziel `support_ally` erst, wenn Bots in Allianzen sind (Entscheidung C).

## Scheibe 5: Diplomatie

- `alliance_relations` (alliance_a, alliance_b mit a < b, kind ally|nap|war, status
  proposed|active, proposed_by, created_at). Bündnis und NAP brauchen Annahme, Krieg ist einseitig
  und sofort aktiv. Beenden einseitig; Krieg erst nach 48 Stunden beendbar.
- Wirkung nur in Darstellung: Kartenfarbe verbündet oder Feind, Diplomatieliste im Profil,
  Logbuch an alle Mitglieder beider Seiten.
- Kriegsstand: aus den Kampfberichten zwischen beiden Allianzen seit Kriegsbeginn berechnet
  (vernichtete Schiffe, gesenkte Integrität, vernichtete Stationen). Keine eigene Zähltabelle;
  `combat/war-score.ts` zählt über die aktuellen Mitglieder (known-limit).
- Grenze: höchstens 3 Bündnisse pro Allianz (wie Travian), NAP und Krieg unbegrenzt. Eigene
  Bündnisvorschläge zählen mit, eingehende nicht.
- Diplomatie führen Gründer und Offiziere (Recht `diplomacy`). Vorschläge sehen nur die Mitglieder
  der beiden Allianzen, aktive Beziehungen alle. Umgesetzt: `GET|POST /alliances/:id/relations`,
  `POST .../relations/:relationId/accept`, `DELETE .../relations/:relationId`; Kartenlabels in
  Grün (Bündnis), Gelb (NAP), Rot (Krieg).

## Scheibe 6: Allianz-Radar

Ziel: Jedes Mitglied sieht, was irgendeine Station der Allianz erfasst. Das ist der stärkste
Vorteil einer Allianz und kommt deshalb zuletzt, wenn Kern, Lagebild und Verteidigung im Playtest
laufen.

**Befund im Code:** Jede Sichtbarkeitsprüfung geht durch `getUserScannerCoverages(userId)` in
`services/station/scanner-coverage.ts`: Karte (`/world/chunks`), Asteroiddetail, Mining-Zuweisung
und -Vorschau, Autonomie, Kampfprognose, Stationen und Bots. Das Radar ist damit eine Änderung an
einer Stelle, keine zweite Regel.

**6.1 Gemeinsame Abdeckung**

- Regel: Die Abdeckung eines Mitglieds ist die Vereinigung der Scannerkreise aller Stationen aller
  Mitglieder. Jede Station nutzt ihr eigenes Scannerlevel und die Sensor-Arrays-Forschung ihres
  Besitzers. Heute nimmt die Funktion die Forschung des Betrachters; das wird pro Besitzer.
- Die Abdeckung gilt für Sicht und Aufträge gleichermaßen, wie heute im eigenen Stationsnetz: Ein
  Mitglied darf einen Asteroiden abbauen, den nur ein Verbündeter erfasst. Ein Pfad, eine Regel.
- Persönlich bleiben: von eigenen Minern aufgedeckte Asteroiden außerhalb der Abdeckung und die
  Forschungssperre für Kyber und Astatin (die Adern sieht nur, wer die Forschung hat).
- Red (Integration): Ein Mitglied sieht einen Asteroiden, den nur die Station eines Verbündeten
  erfasst, und kann Miner zuweisen. Nach dem Rauswurf liefern Detail und Zuweisung sofort
  `NOT_FOUND`. Ein Spieler ohne Allianz sieht genau dasselbe wie vorher.
- `docs/scanner-visibility.md`: Regel ergänzen, den Punkt aus „Bewusst vertagt“ streichen.

**6.2 Messen**

- Heute hat ein Spieler wenige Kreise, eine volle Allianz hat 20 × Stationen pro Mitglied, also
  leicht 60–100. `visibleChunkBounds` erzeugt einen Chunkbereich pro Kreis und damit eine
  Bedingung pro Kreis in SQL; die Punktprüfung wächst mit Objekte × Kreise.
- Vor dem Cache messen: `GET /world/chunks` und `GET /world/trips` mit einer Allianz von 20
  Mitgliedern zu je 4 Stationen, p95 vorher und nachher. Schwelle wie im Sichtbarkeitsdokument:
  über 100 ms p95 ist zu langsam.
- Erste billige Abhilfe ohne Cache: überlappende Chunkbereiche vor der Abfrage zusammenlegen.

**6.3 Cache der Allianzabdeckung**

- Gecacht wird nur die Kreisliste pro Allianz, im Speicher des API-Prozesses, Schlüssel
  `allianceId`.
- Gültigkeit über eine Versionsspalte `alliances.coverage_version`. Jede Änderung der Abdeckung
  erhöht sie in derselben Transaktion: Station gegründet oder vernichtet, Scanner
  ausgebaut, Sensor Arrays erforscht, Mitglied beigetreten, ausgetreten oder entfernt. Eine Anfrage
  liest die Version (eine Zeile per Primärschlüssel) und nimmt die Liste aus dem Cache, wenn die
  Version passt, sonst lädt sie neu.
- Damit bleibt PostgreSQL die Quelle, der Cache ist auch mit mehreren API-Prozessen nie veraltet,
  und eine Berechtigung hängt nie an einer alten Liste.
- Risiko: Ein vergessener Auslöser macht die Abdeckung veraltet. Deshalb erhöhen die vorhandenen
  Abschlusspfade (Bau, Forschung, Gründung, Vernichtung) die Version über eine gemeinsame Funktion
  `touchAllianceCoverage(tx, userId)`, und ein Test pro Auslöser prüft, dass der neue Kreis bei der
  nächsten Anfrage sichtbar ist.
- `known-limit:` Der Cache wächst mit der Zahl der Allianzen ohne Verdrängung. Eine Obergrenze mit
  LRU erst, wenn der Speicher es verlangt.

**Umgesetzt:** `alliance` liegt jetzt eine Schicht unter `station` (Schicht 2 und 3), damit die
Scanner-Abdeckung die Mitglieder lesen kann. Die Version kommt aus der Sequenz
`alliance_coverage_version_seq`. Ein zurückgerollter Bump wird so nie wiederverwendet, und der
Cache kann keine Liste unter einer gültigen Version halten. Messung (20 × 4 Stationen, 20.000
Asteroiden): `GET /world/chunks` 57 ms p95, unter der Schwelle. Das Zusammenlegen der Chunkbereiche
entfällt. Kein Miner-Test für die Zuweisung: Normale Asteroiden dürfen ohnehin blind abgebaut
werden. Der Test prüft Trümmer über das Asteroiddetail.

## Entscheidungen

Bestätigt am 2026-11-30.

- **A. Mitgliedergrenze:** mindestens 20; überlegt wird, ganz ohne Grenze zu spielen. Die Grenze
  bleibt ein Wert in `game-config` (`null` = keine Grenze). Wir starten mit 20 und heben nach dem
  Playtest an oder auf. Grund: Anheben ist eine Konfigurationsänderung, eine nachträglich
  eingeführte Grenze zwingt Allianzen, Mitglieder zu entlassen. Außerdem wachsen mit dem Radar die
  Kosten jeder Sichtbarkeitsabfrage mit der Mitgliederzahl.
- **B. Gründen:** ohne Voraussetzung, jeder Spieler kann sofort gründen.
- **C. Bots:** vorerst nicht in Allianzen.
- **D. Angriff in der eigenen Allianz:** hart gesperrt.
- **E. Gemeinsamer Angriff (AKS):** kein Feature. Gleichzeitige Ankunft mehrerer Angriffe ist
  Spielertiming.
- **F. Allianz-Radar:** kommt, als letzte Scheibe (6) mit Cache der Allianzabdeckung.

## Nicht in diesem Plan

- Allianzboni, Allianzforschung, Allianzbank, Ressourcenspenden oder -transfer zwischen Spielern.
- Frei konfigurierbare Ränge und Rechte, Allianzforum mit Unterforen.
- Chat in Echtzeit, private Nachrichten (Backlog 6, eigener Plan).
- Allianzwechsel ganzer Stationen, Übernahme, Fusion zweier Allianzen.
- Bashregel und Urlaubsmodus.
- Gemeinsamer Angriff mehrerer Spieler (Entscheidung E).
