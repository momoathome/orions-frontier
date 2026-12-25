<script setup lang="ts">
import LegalPage from './LegalPage.vue';
import { operator } from './operator.js';
</script>

<template>
  <LegalPage title="Impressum" note="Legal notice required by German law, in German.">
    <h2>Angaben gemäß § 5 DDG</h2>
    <address class="not-italic">
      {{ operator.name }}
      <template v-for="line in operator.address" :key="line"><br />{{ line }}</template>
    </address>
    <h2>Kontakt</h2>
    <p>
      E-Mail: <a :href="`mailto:${operator.email}`">{{ operator.email }}</a>
    </p>
    <h2>Inhalte melden</h2>
    <p>
      Nachrichten, Allianz-Beiträge und Namen stammen von Spielern. Rechtswidrige oder beleidigende
      Inhalte kannst du an dieselbe Adresse melden. Nenne bitte den Spielernamen, den Ort im Spiel
      und den Grund.
    </p>
  </LegalPage>
</template>
