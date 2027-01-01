// Shows notifications outside the tab. It runs without a page, so nothing here may rely on one.
// The messages to pages are read in src/features/notifications/store.ts, the payload is PushPayload
// in packages/shared/src/notifications.ts. No fetch handler: the game is not cached here.

/** A page that does not confirm the sound by then is asleep or not allowed to play. */
const SOUND_TIMEOUT_MS = 500;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** Open game tabs, the one in use first. */
async function gamePages() {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const rank = (page) => (page.focused ? 0 : page.visibilityState === 'visible' ? 1 : 2);
  return pages
    .filter((page) => new URL(page.url).pathname === '/map')
    .sort((a, b) => rank(a) - rank(b));
}

function askToPlay(page, kind) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => resolve(false), SOUND_TIMEOUT_MS);
    port1.onmessage = (event) => {
      clearTimeout(timeout);
      resolve(event.data === true);
    };
    const deadline = Date.now() + SOUND_TIMEOUT_MS;
    page.postMessage({ type: 'sound', kind, deadline }, [port2]);
  });
}

/** One page plays the game's own sound, so three open tabs do not sound three times. */
async function playInOnePage(pages, kind) {
  for (const page of pages.slice(0, 3)) {
    if (await askToPlay(page, kind)) return true;
  }
  return false;
}

async function handlePush(payload) {
  const pages = await gamePages();
  const isTest = payload.kind === 'test';
  if (isTest) for (const page of pages) page.postMessage({ type: 'test-arrived' });
  const played = payload.quiet || (await playInOnePage(pages, payload.kind));
  // The game itself already shows what happened; a test is there to be seen.
  if (pages.some((page) => page.focused) && !isTest) return;
  const time = payload.at
    ? ` ${new Date(payload.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : '';
  await self.registration.showNotification(payload.title, {
    body: payload.body + time,
    tag: payload.tag,
    icon: '/apple-touch-icon.png',
    silent: played,
    requireInteraction: payload.kind === 'attack' && !payload.quiet,
    data: payload.target ?? null,
  });
}

self.addEventListener('push', (event) => {
  if (event.data) event.waitUntil(handlePush(event.data.json()));
});

async function openTarget(target) {
  const [page] = await gamePages();
  if (page) {
    if (target) page.postMessage({ type: 'open', target });
    await page.focus();
    return;
  }
  const query = target ? `?${new URLSearchParams(target)}` : '';
  await self.clients.openWindow(`/map${query}`);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openTarget(event.notification.data));
});
