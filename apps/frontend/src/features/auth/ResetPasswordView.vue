<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import AuthShell from './AuthShell.vue';
import { useAuthStore } from './store.js';

const router = useRouter();
const token = window.location.hash.slice(1);
// Out of the address bar and the history once read.
window.history.replaceState(window.history.state, '', window.location.pathname);

const password = ref('');
const busy = ref(false);
const error = ref<string | null>(token ? null : 'This link is incomplete. Request a new one.');

async function submit() {
  busy.value = true;
  error.value = null;
  try {
    await apiClient.post('/auth/reset-password', { token, newPassword: password.value });
    // A session open in this browser ended with the old password.
    useAuthStore().logout();
    await router.push('/login');
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Could not reach the server. Try again.');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AuthShell
    title="Choose a new password"
    lead="Afterwards you log in again, here and on every other device."
  >
    <template #switch>
      <router-link to="/login" class="text-sm text-ui-soft transition-colors hover:text-ui-bright">
        Log in
      </router-link>
    </template>
    <form class="flex flex-col gap-5" @submit.prevent="submit">
      <label class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">New password</span>
        <input
          v-model="password"
          class="ui-input h-11"
          required
          type="password"
          autofocus
          minlength="12"
          maxlength="128"
          autocomplete="new-password"
          placeholder="At least 12 characters"
        />
      </label>
      <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
      <button
        type="submit"
        class="ui-btn ui-btn-cta mt-1 h-11 w-full text-[15px]"
        :disabled="busy || !token"
      >
        {{ busy ? 'Saving…' : 'Save password' }}
      </button>
      <router-link
        to="/forgot-password"
        class="text-sm text-ui-soft underline hover:text-ui-bright"
      >
        Request a new link
      </router-link>
    </form>
  </AuthShell>
</template>
