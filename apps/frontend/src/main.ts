// First: Zod reads this while the schemas of the other imports are created.
import './shared/lib/zod-config.js';
import { createApp, createSSRApp } from 'vue';
import {
  SCROLL_RESTORATION_CAPTURE_DEFAULT,
  SCROLL_RESTORATION_RESTORE_DEFAULT,
  ScrollRestoration,
} from 'vue-router/experimental';
import App from './App.vue';
import { router } from './router';
import { useAuthStore } from './features/auth/index.js';
import { reportError, watchErrors } from './shared/lib/error-report.js';
import { countVisit } from './shared/lib/visits.js';
// Self-hosted: no request to Google, so no IP leaves for a third party.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './style.css';

watchErrors();
const authStore = useAuthStore();
const root = document.querySelector('#app');
const firstPage = router.resolve(window.location.pathname);
const target = firstPage.meta;
// Before the session is restored, which removes an expired login.
countVisit(firstPage, authStore.hasStoredSession());
// Players on their way to the map should not see the prerendered front page flash by.
if (target.guestOnly && authStore.hasStoredSession()) root?.replaceChildren();
/** The build prerendered this page (prerender.ts): take over its markup instead of redrawing it. */
const prerendered = target.page !== undefined && Boolean(root?.hasChildNodes());
const app = prerendered ? createSSRApp(App) : createApp(App);
app.config.errorHandler = (error) => {
  // Vue logs errors itself only while no handler is set.
  console.error(error);
  reportError(error);
};

// Restore session BEFORE registering the router so the initial navigation
// guard already sees the correct isAuthenticated state.
void authStore.restoreSession().finally(async () => {
  app.use(ScrollRestoration, {
    router,
    capture: SCROLL_RESTORATION_CAPTURE_DEFAULT,
    restore: SCROLL_RESTORATION_RESTORE_DEFAULT,
  });
  app.use(router);
  // The view loads lazily; it has to be there before Vue compares it with the markup.
  if (prerendered) await router.isReady();
  app.mount('#app');
});
