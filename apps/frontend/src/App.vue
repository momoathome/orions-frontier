<script setup lang="ts">
import { watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from './features/auth/index.js';
import { useNotificationStore } from './features/notifications/index.js';
import { wsClient } from './shared/api/ws-client';

const authStore = useAuthStore();
const router = useRouter();

// Connect (or reconnect) as soon as a token is available, regardless of route.
// Runs once on mount if already logged in, and again if the user logs in later.
// Logout and an expired session (HTTP 401, WS 4401) clear the token and leave the game.
watch(
  () => authStore.token,
  (token) => {
    if (token) {
      wsClient.connect(token);
      return;
    }
    wsClient.disconnect();
    // A full page load, so no store keeps the previous account's stations, logbook or reports.
    if (router.currentRoute.value.meta.requiresAuth) window.location.assign('/login');
  },
  { immediate: true }
);

// A new password changes the token and ends the old registration, so this browser registers again.
const notifications = useNotificationStore();
watch(
  () => [authStore.token, authStore.user?.id] as const,
  ([token, userId]) => {
    if (token && userId) void notifications.followSession(userId);
    else if (!authStore.hasStoredSession()) void notifications.followSession(null);
  },
  { immediate: true }
);
</script>

<template>
  <div id="app">
    <router-view />
  </div>
</template>

<style scoped>
#app {
  width: 100%;
  height: 100vh;
}
</style>
