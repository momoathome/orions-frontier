import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { useAuthStore } from './features/auth/index.js';
import { reportError, watchErrors } from './shared/lib/error-report.js';
// Self-hosted: no request to Google, so no IP leaves for a third party.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './style.css';

watchErrors();
const app = createApp(App);
app.config.errorHandler = (error) => {
  // Vue logs errors itself only while no handler is set.
  console.error(error);
  reportError(error);
};

// Restore session BEFORE registering the router so the initial navigation
// guard already sees the correct isAuthenticated state.
const authStore = useAuthStore();
void authStore.restoreSession().finally(() => {
  app.use(router);
  app.mount('#app');
});
