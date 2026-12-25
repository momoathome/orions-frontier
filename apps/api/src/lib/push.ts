import { setTimeout as sleep } from 'node:timers/promises';
import { logger } from './logger.js';
import { appUrl } from './mail.js';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface PushOptions {
  /** How long the push service keeps it for a browser that is not running. */
  ttlSeconds: number;
  urgency: 'normal' | 'high';
  /** Of several waiting pushes with one topic only the newest arrives. */
  topic: string;
}
/** Sends once; rejects with a `statusCode` when the push service refuses. */
type Transport = (target: PushTarget, payload: string, options: PushOptions) => Promise<void>;

/** Browsers only hand out addresses of these services; anything else could be an internal host. */
const PUSH_SERVICES = [
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/,
  /\.push\.apple\.com$/,
];
export function isPushService(endpoint: string): boolean {
  const url = new URL(endpoint);
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    PUSH_SERVICES.some((service) => service.test(url.hostname))
  );
}

/** Null turns notifications off; production requires both keys (env.ts). */
export const pushPublicKey = (): string | null =>
  (process.env['VAPID_PRIVATE_KEY'] && process.env['VAPID_PUBLIC_KEY']) || null;

const webPush: Transport = async ({ endpoint, p256dh, auth }, payload, options) => {
  const { sendNotification } = await import('web-push');
  const site = appUrl();
  await sendNotification({ endpoint, keys: { p256dh, auth } }, payload, {
    vapidDetails: {
      // Push services want a contact and refuse plain http.
      subject: site.startsWith('https:') ? site : 'mailto:dev@example.com',
      publicKey: process.env['VAPID_PUBLIC_KEY'] ?? '',
      privateKey: process.env['VAPID_PRIVATE_KEY'] ?? '',
    },
    TTL: options.ttlSeconds,
    urgency: options.urgency,
    topic: options.topic,
    timeout: 10_000,
  });
};

let transport = webPush;
/** For tests: receives every push instead of the push services. */
export const usePushTransport = (replacement: Transport | null) => {
  transport = replacement ?? webPush;
};

const RETRY_AFTER_MS = [1_000, 5_000];
const statusOf = (error: unknown): number | null =>
  error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
    ? error.statusCode
    : null;

/** 'gone' means the browser unsubscribed and the address is dead for good. */
export async function sendPush(
  target: PushTarget,
  payload: string,
  options: PushOptions
): Promise<'sent' | 'gone' | 'failed'> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await transport(target, payload, options);
      return 'sent';
    } catch (error) {
      const status = statusOf(error);
      if (status === 404 || status === 410) return 'gone';
      const wait = RETRY_AFTER_MS[attempt];
      // Without a status it never got an answer; other 4xx would fail again.
      if (wait === undefined || (status !== null && status < 500 && status !== 429)) {
        // The address is a secret of that browser, so only its host is logged.
        const service = new URL(target.endpoint).hostname;
        logger.warn({ service, status, err: error }, 'Push not delivered');
        return 'failed';
      }
      await sleep(wait);
    }
  }
}
