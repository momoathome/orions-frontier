import {
  notificationKinds,
  type NotificationKind,
  type NotificationTarget,
  type PushConfig,
  type PushPayload,
  type PushSubscriptionRequest,
} from '@orions-frontier/shared';
import { computed, reactive } from 'vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { announce, playSound, unlockSoundOnInput } from './sounds.js';

const WORKER_URL = '/sw.js';
const VOLUME_KEY = 'notification_volume';
const TEST_TIMEOUT_MS = 15_000;

const supported =
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const state = reactive<{
  permission: NotificationPermission;
  /** The player wants them in this browser; without the permission they still do not come. */
  wanted: boolean;
  subscribed: boolean;
  muted: NotificationKind[];
  /** 0 to 1. */
  volume: number;
  busy: boolean;
  error: string | null;
  test: 'idle' | 'waiting' | 'arrived' | 'missing' | 'refused';
}>({
  permission: supported ? Notification.permission : 'denied',
  wanted: false,
  subscribed: false,
  muted: [],
  volume: Number(localStorage.getItem(VOLUME_KEY) ?? 0.7),
  busy: false,
  error: null,
  test: 'idle',
});

const active = computed(() => state.wanted && state.subscribed && state.permission === 'granted');

// Per account and browser: another player logging in here decides for themselves.
let userId: string | null = null;
const prefsKey = () => `notifications:${userId ?? ''}`;
function loadPrefs() {
  let stored: { wanted?: boolean; muted?: string[] } = {};
  try {
    stored = JSON.parse(localStorage.getItem(prefsKey()) ?? '{}');
  } catch {
    // Unreadable settings count as none.
  }
  state.wanted = stored.wanted === true;
  state.muted = notificationKinds.filter((kind) => stored.muted?.includes(kind));
}
const savePrefs = () => {
  localStorage.setItem(prefsKey(), JSON.stringify({ wanted: state.wanted, muted: state.muted }));
};

const currentSubscription = async () =>
  (await (
    await navigator.serviceWorker.getRegistration(WORKER_URL)
  )?.pushManager.getSubscription()) ?? null;

const toBase64Url = (buffer: ArrayBuffer | null) =>
  buffer &&
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

/** Explains a refusal the player can do something about. */
class PushRefused extends Error {}

async function subscribe(): Promise<PushSubscription> {
  const { publicKey } = await apiClient.get<PushConfig>('/me/notifications');
  if (!publicKey) throw new PushRefused('This server does not send notifications.');
  await navigator.serviceWorker.register(WORKER_URL);
  const { pushManager } = await navigator.serviceWorker.ready;
  const existing = await pushManager.getSubscription();
  if (existing) {
    if (toBase64Url(existing.options.applicationServerKey) === publicKey) return existing;
    // Made for a server key that no longer exists.
    await existing.unsubscribe();
  }
  try {
    return await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  } catch {
    throw new PushRefused(
      'Your browser refused. Private windows cannot do this, and Brave needs “Use Google services for push messaging” in its privacy settings.'
    );
  }
}

async function register(): Promise<void> {
  const subscription = await subscribe();
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.['p256dh'] || !keys['auth']) throw new PushRefused('No address given.');
  await apiClient.put('/me/notifications/subscription', {
    endpoint,
    keys: { p256dh: keys['p256dh'], auth: keys['auth'] },
    muted: state.muted,
  } satisfies PushSubscriptionRequest);
  state.subscribed = true;
}

/** The browser drops the address, so the server deletes it when it next tries to send. */
async function unsubscribe(): Promise<void> {
  state.subscribed = false;
  await (await currentSubscription())?.unsubscribe();
}

// One after another, or a slow registration could finish after the logout that should end it.
let queue: Promise<unknown> = Promise.resolve();
const queued = (work: () => Promise<void>): Promise<void> => {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
};

/** Follows the login: registers this browser again for the player, or ends it with the session. */
async function followSession(session: string | null): Promise<void> {
  if (!supported) return;
  userId = session;
  loadPrefs();
  await queued(async () => {
    if (session === null) await unsubscribe();
    else if (state.wanted && state.permission === 'granted') await register();
  }).catch(() => undefined);
}

async function run(work: () => Promise<void>): Promise<void> {
  state.busy = true;
  state.error = null;
  try {
    await queued(work);
  } catch (cause) {
    state.error =
      cause instanceof PushRefused ? cause.message : apiErrorMessage(cause, 'That did not work.');
  } finally {
    state.busy = false;
  }
}

/** Must run in a click: only then may the browser ask the player. */
async function turnOn(): Promise<void> {
  if (!supported) return;
  state.permission = await Notification.requestPermission();
  if (state.permission !== 'granted') return;
  await run(async () => {
    await register();
    state.wanted = true;
    savePrefs();
  });
}

async function turnOff(): Promise<void> {
  state.wanted = false;
  state.test = 'idle';
  savePrefs();
  await run(unsubscribe);
}

async function setMuted(kind: NotificationKind, muted: boolean): Promise<void> {
  state.muted = notificationKinds.filter((k) => (k === kind ? muted : state.muted.includes(k)));
  savePrefs();
  await run(register);
}

function setVolume(volume: number): void {
  state.volume = volume;
  localStorage.setItem(VOLUME_KEY, String(volume));
}

let testTimer = 0;
async function sendTest(): Promise<void> {
  window.clearTimeout(testTimer);
  state.test = 'waiting';
  await run(async () => {
    const endpoint = (await currentSubscription())?.endpoint;
    if (!endpoint) throw new PushRefused('This browser is not registered. Turn it off and on.');
    const { sent } = await apiClient.post<{ sent: boolean }>('/me/notifications/test', {
      endpoint,
    });
    if (!sent) state.test = 'refused';
  });
  if (state.error) state.test = 'refused';
  testTimer = window.setTimeout(() => {
    if (state.test === 'waiting') state.test = 'missing';
  }, TEST_TIMEOUT_MS);
}

type WorkerMessage =
  | { type: 'sound'; kind: PushPayload['kind']; deadline: number }
  | { type: 'open'; target: NotificationTarget }
  | { type: 'test-arrived' };

/** Plays sounds for the service worker and follows clicks on notifications while the game is open. */
function start(open: (target: NotificationTarget) => void): () => void {
  if (!supported) return () => undefined;
  const stopUnlocking = unlockSoundOnInput();
  const onMessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if (message.type === 'open') open(message.target);
    else if (message.type === 'test-arrived') state.test = 'arrived';
    // A page that was asleep reads this too late, when the system sound has already played.
    else if (Date.now() < message.deadline) {
      void announce(message.kind, state.volume).then((played) => {
        event.ports[0]?.postMessage(played);
      });
    }
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  navigator.serviceWorker.startMessages();

  // The player may allow or block it in the browser's own menu at any time.
  let status: PermissionStatus | null = null;
  const onPermission = () => {
    state.permission = Notification.permission;
    if (userId && state.wanted && state.permission === 'granted') void run(register);
  };
  void navigator.permissions
    .query({ name: 'notifications' })
    .then((result) => {
      status = result;
      status.addEventListener('change', onPermission);
    })
    .catch(() => undefined);
  return () => {
    stopUnlocking();
    navigator.serviceWorker.removeEventListener('message', onMessage);
    status?.removeEventListener('change', onPermission);
  };
}

const preview = (kind: NotificationKind) => playSound(kind, state.volume);

const notificationStore = reactive({
  state,
  supported,
  active,
  followSession,
  turnOn,
  turnOff,
  setMuted,
  setVolume,
  sendTest,
  preview,
  start,
});

export const useNotificationStore = () => notificationStore;
