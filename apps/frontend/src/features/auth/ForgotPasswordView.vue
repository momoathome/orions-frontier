<script setup lang="ts">
import { ref } from 'vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import AuthShell from './AuthShell.vue';

const email = ref('');
const busy = ref(false);
const sent = ref(false);
const error = ref<string | null>(null);

async function submit() {
  busy.value = true;
  error.value = null;
  try {
    await apiClient.post('/auth/forgot-password', { email: email.value });
    sent.value = true;
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Could not reach the server. Try again.');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AuthShell title="Reset your password" lead="We mail you a link to choose a new one.">
    <template #switch>
      <router-link to="/login" class="text-sm text-ui-soft transition-colors hover:text-ui-bright">
        Log in
      </router-link>
    </template>
    <p v-if="sent" role="status" class="text-[15px] text-ui-soft">
      If an account uses <strong class="text-ui-bright">{{ email }}</strong
      >, the link is on its way. It works once and for 30 minutes. Nothing there? Check your spam
      folder.
    </p>
    <form v-else class="flex flex-col gap-5" @submit.prevent="submit">
      <label class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">Email</span>
        <input
          v-model="email"
          class="ui-input h-11"
          required
          type="email"
          autofocus
          autocomplete="username"
        />
      </label>
      <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
      <button type="submit" class="ui-btn ui-btn-cta mt-1 h-11 w-full text-[15px]" :disabled="busy">
        {{ busy ? 'Sending…' : 'Send link' }}
      </button>
    </form>
  </AuthShell>
</template>
