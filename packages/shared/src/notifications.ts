import { z } from 'zod';

/** What a player can be told about outside the tab; each kind has its own sound and switch. */
export const notificationKinds = [
  'attack',
  'battle',
  'research',
  'construction',
  'storage',
  'message',
] as const;
export const NotificationKindSchema = z.enum(notificationKinds);
export type NotificationKind = z.infer<typeof NotificationKindSchema>;

/** One browser that wants notifications, as `PushSubscription.toJSON()` describes it. */
export const PushSubscriptionRequestSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(1_000),
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{87}=?$/),
    auth: z.string().regex(/^[\w-]{22}={0,2}$/),
  }),
  muted: z.array(NotificationKindSchema).max(notificationKinds.length),
});
export type PushSubscriptionRequest = z.infer<typeof PushSubscriptionRequestSchema>;

export const PushEndpointRequestSchema = PushSubscriptionRequestSchema.pick({ endpoint: true });
export type PushEndpointRequest = z.infer<typeof PushEndpointRequestSchema>;

export const PushConfigSchema = z
  .object({
    publicKey: z.string().nullable().describe('Null while the server has no push keys.'),
  })
  .meta({ id: 'PushConfig' });
export type PushConfig = z.infer<typeof PushConfigSchema>;

/** Where a click leads; also the `view` and `id` parameters of `/map`. */
export interface NotificationTarget {
  view: 'station' | 'battle' | 'research' | 'messages';
  id?: string;
}

/** What the service worker (apps/frontend/public/sw.js) receives. */
export interface PushPayload {
  kind: NotificationKind | 'test';
  title: string;
  body: string;
  /** ISO time the service worker appends to the body in the player's time zone. */
  at?: string;
  /** A newer notification with the same tag replaces the older one. */
  tag: string;
  /** Shown without a sound: it takes an earlier alarm back. */
  quiet?: boolean;
  target?: NotificationTarget;
}
