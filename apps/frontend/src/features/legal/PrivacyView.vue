<script setup lang="ts">
import LegalPage from './LegalPage.vue';
import { operator } from './operator.js';
</script>

<!-- Describes what the server really stores. A change to account data, logs or mails changes this too. -->
<template>
  <LegalPage
    title="Datenschutzerklärung"
    note="Privacy policy, in German. Short version: we store what the game needs and on which days you play, the operator can look at a single account to help or against abuse, the operator reads the feedback you send, we count how often the public pages are opened without recognising anybody, there is no advertising and no analytics service of others, and you can delete your account in the settings."
  >
    <h2>Verantwortlich</h2>
    <address class="not-italic">
      {{ operator.name }}
      <template v-for="line in operator.address" :key="line"><br />{{ line }}</template>
      <br />E-Mail: <a :href="`mailto:${operator.email}`">{{ operator.email }}</a>
    </address>

    <h2>Konto und Spiel</h2>
    <p>
      Für dein Konto speichern wir Spielername, E-Mail-Adresse, Passwort (nur als Hash), den
      Zeitpunkt der Registrierung und deinen letzten Besuch. Dazu kommt dein Spielstand: Stationen,
      Flotten, Forschung, Kämpfe, Logbuch, Allianz und Einstellungen. Ohne diese Daten funktioniert
      das Spiel nicht (Art. 6 Abs. 1 lit. b DSGVO).
    </p>
    <p>
      Andere Spieler sehen deinen Spielernamen, deine Stationen, deinen Rang und deine Allianz.
      Deine E-Mail-Adresse sehen sie nicht.
    </p>

    <p>
      Legst du in den Einstellungen ein API-Token für ein eigenes Werkzeug an, speichern wir seinen
      Namen, einen Hash, den Zeitpunkt und das Ablaufdatum. Wer das Token hat, kann deinen
      Spielstand lesen, aber weder deine Nachrichten noch deine E-Mail-Adresse. Es endet, wenn du es
      widerrufst, dein Passwort änderst oder dein Konto löschst, spätestens nach einem Jahr.
    </p>

    <h2>Auswertung des Spiels</h2>
    <p>
      Wir speichern, an welchen Tagen du im Spiel warst, und werten deinen Spielstand aus, zum
      Beispiel welche Anfängermissionen Spieler abschließen oder überspringen. So sehen wir, wo das
      Spiel zu schwer oder unklar ist (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Die
      einzelnen Tage löschen wir nach 90 Tagen und mit deinem Konto. Danach bleibt nur, wie viele
      Spieler eines Registrierungstags an einem Tag gespielt haben, ohne Namen oder Konto. Außerdem
      bewahren wir Tageswerte über alle Spieler auf, zum Beispiel wie voll die Lager im Mittel sind,
      ebenfalls ohne Namen. Das alles geschieht auf unserem eigenen Server, private Nachrichten
      werten wir nicht aus.
    </p>

    <h2>Einblick in einzelne Konten</h2>
    <p>
      Der Betreiber kann sich ein einzelnes Konto ansehen, um einem Spieler zu helfen, um Missbrauch
      zu verhindern und um das Spiel zu verbessern. Sichtbar sind dabei deine E-Mail-Adresse, der
      Zeitpunkt deiner Registrierung und deines letzten Besuchs, die Tage, an denen du gespielt
      hast, dein Spielstand, dein Logbuch, deine Kämpfe, dein Feedback und ob Benachrichtigungen
      eingeschaltet sind. Private Nachrichten und Allianz-Beiträge werden dort nicht angezeigt.
      Nichts davon geht an andere. Bittest du uns um Hilfe, gehört das zum Spiel (Art. 6 Abs. 1 lit.
      b DSGVO), sonst ist es unser berechtigtes Interesse (Art. 6 Abs. 1 lit. f DSGVO).
    </p>

    <h2>Maßnahmen gegen Missbrauch</h2>
    <p>
      Der Betreiber kann ein Konto sperren, einen unzumutbaren Spielernamen ändern und dir einen
      Link für ein neues Passwort schicken. Dazu speichern wir die Maßnahme, den Grund, den
      Zeitpunkt und bei einer Namensänderung den bisherigen Namen, bis das Konto gelöscht wird. Das
      dient dem Schutz des Spiels und der anderen Spieler (berechtigtes Interesse, Art. 6 Abs. 1
      lit. f DSGVO). Hast du uns um Hilfe gebeten, gehört es zum Spiel (Art. 6 Abs. 1 lit. b DSGVO).
    </p>
    <p>
      Der Betreiber kann sich zu einem Konto kurze Notizen machen, zum Beispiel, dass er dich
      verwarnt hat. So erkennt er, ob sich etwas wiederholt (berechtigtes Interesse, Art. 6 Abs. 1
      lit. f DSGVO). Nur er sieht sie. Sie werden nach zwölf Monaten gelöscht, und mit dem Konto
      sofort. Auf Anfrage teilen wir dir mit, was dort über dich steht.
    </p>
    <p>
      Ist dein Konto gesperrt, kannst du dich nicht anmelden, und deine API-Tokens funktionieren
      nicht. Deine Stationen bleiben im Spiel.
    </p>

    <h2>Nachrichten</h2>
    <p>
      Private Nachrichten und Allianz-Beiträge speichern wir auf dem Server, damit die Empfänger sie
      lesen können. Sie sind nicht Ende-zu-Ende-verschlüsselt.
    </p>

    <h2>Feedback</h2>
    <p>
      Schickst du uns über „Feedback“ eine Nachricht, speichern wir den Text, den Zeitpunkt, dein
      Konto und ob wir nachfragen dürfen. Der Betreiber liest sie zusammen mit deinem Spielernamen,
      um das Spiel zu verbessern und dir zu helfen (berechtigtes Interesse, Art. 6 Abs. 1 lit. f
      DSGVO). Antwortet er dir im Spiel, speichern wir auch die Antwort und wann du sie geöffnet
      hast. Per E-Mail fragen wir nur nach, wenn du das Kästchen dafür ankreuzt (Einwilligung, Art.
      6 Abs. 1 lit. a DSGVO). Du widerrufst sie mit einer Nachricht an die Adresse oben. Die
      Nachricht und die Antwort bleiben gespeichert, bis du dein Konto löschst, auf Anfrage löschen
      wir sie früher. Sie gehen an niemanden sonst.
    </p>

    <h2>Besuche der öffentlichen Seiten</h2>
    <p>
      Wir zählen pro Tag, Seite und Sprache, wie oft ein Besuch auf einer öffentlichen Seite
      beginnt, zum Beispiel auf der Startseite oder der Anleitung. So sehen wir, ob Besucher das
      Spiel ausprobieren (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Dafür setzen wir
      keine Cookies und legen nichts in deinem Browser ab. Zu der Zählung speichern wir weder deine
      IP-Adresse noch deine Browserkennung, deshalb können wir niemanden wiedererkennen. Die
      Browserkennung prüfen wir nur beim Aufruf, um Suchmaschinen auszulassen. Gezählt wird auf
      unserem eigenen Server, ein anderer Dienst ist nicht beteiligt.
    </p>

    <h2>Server-Protokolle und Fehlerberichte</h2>
    <p>
      Bei jedem Aufruf protokolliert der Server Zeitpunkt, Adresse der Anfrage, Ergebnis und deine
      gekürzte IP-Adresse. Tritt im Browser ein unerwarteter Fehler auf, sendet das Spiel die
      Fehlermeldung, die Stelle im Programm, die Seite und die Browserkennung an unseren eigenen
      Server, ohne dein Konto zu nennen. Um Angriffe zu bremsen, hält der Server die volle
      IP-Adresse kurzzeitig im Arbeitsspeicher. Das brauchen wir für einen sicheren und stabilen
      Betrieb (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Die Protokolle sind in der Größe
      begrenzt, die ältesten Einträge werden laufend überschrieben. Fehlermeldungen zählen wir
      außerdem für den Betreiber, ohne Konto und IP-Adresse, und löschen sie nach etwa einem Tag.
    </p>

    <h2>Speicher in deinem Browser</h2>
    <p>
      Das Spiel legt deine Anmeldung und deine Anzeige-Einstellungen im lokalen Speicher des
      Browsers ab. Das ist technisch nötig (§ 25 Abs. 2 Nr. 2 TDDDG). Cookies, Werbung oder
      Analysedienste anderer Anbieter gibt es nicht, und Schriften und Bilder liegen auf unserem
      Server.
    </p>

    <h2>Benachrichtigungen</h2>
    <p>
      Nur wenn du sie einschaltest, speichern wir eine Adresse, unter der dein Browser
      Benachrichtigungen empfängt, und welche du möchtest. Zugestellt werden sie vom Dienst deines
      Browser-Herstellers: Google, Mozilla, Microsoft oder Apple. Er erfährt, wann dein Browser eine
      Nachricht bekommt, den Inhalt kann er nicht lesen. Grundlage ist deine Einwilligung (Art. 6
      Abs. 1 lit. a DSGVO). Du widerrufst sie, indem du die Benachrichtigungen in den Einstellungen
      ausschaltest. Beim Abmelden und beim Löschen des Kontos enden sie ebenfalls.
    </p>

    <h2>Wer Daten erhält</h2>
    <ul>
      <li>Hosting: {{ operator.hosting }}</li>
      <li>
        E-Mail-Versand: {{ operator.mail }}. Eine E-Mail bekommst du nur, wenn du ein neues Passwort
        anforderst, der Betreiber dir einen Link dafür schickt oder wir zu deinem Feedback
        nachfragen dürfen.
      </li>
    </ul>
    <p>Beide verarbeiten die Daten nur in unserem Auftrag (Art. 28 DSGVO).</p>

    <h2>Löschen</h2>
    <p>
      Du kannst dein Konto jederzeit in den Einstellungen löschen. Spielername, E-Mail-Adresse,
      Passwort-Hash, Nachrichten, Beiträge, Feedback, Logbuch, Spielstand und die gespeicherten
      Maßnahmen und Notizen zu deinem Konto sind dann sofort weg. Kampfberichte anderer Spieler
      bleiben erhalten und nennen statt deines Namens „Deleted commander“. In Logbüchern anderer
      Spieler kann dein früherer Spielername in alten Einträgen stehen bleiben; auf Anfrage
      entfernen wir ihn. In Sicherungskopien bleiben gelöschte Daten noch bis zu 14 Tage.
    </p>
    <p>
      Ist dein Konto gesperrt, schreib an die Adresse oben. Wir entsperren es dann, damit du es
      löschen kannst.
    </p>

    <h2>Deine Rechte</h2>
    <p>
      Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und
      Datenübertragbarkeit. Einer Verarbeitung aus berechtigtem Interesse kannst du widersprechen.
      Schreib dafür an die Adresse oben. Du kannst dich außerdem bei einer
      Datenschutz-Aufsichtsbehörde beschweren.
    </p>
  </LegalPage>
</template>
