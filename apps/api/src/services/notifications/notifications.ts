import { createHash } from 'node:crypto';
import {
  AppError,
  ErrorCode,
  type JwtPayload,
  type PushPayload,
  type PushSubscriptionRequest,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { logger } from '../../lib/logger.js';
import { isPushService, pushPublicKey, sendPush } from '../../lib/push.js';
import {
  deleteOldestSubscriptions,
  deleteSubscription,
  listSubscriptions,
  upsertSubscription,
} from './repositories/push-subscriptions.js';

const MAX_BROWSERS = 10;
const DEFAULT_TTL_SECONDS = 12 * 60 * 60;

export interface Notification extends PushPayload {
  userId: string;
  /** Seconds after which it is no longer worth showing. */
  ttlSeconds?: number;
}

export async function saveSubscription(session: JwtPayload, request: PushSubscriptionRequest) {
  if (!isPushService(request.endpoint)) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'This browser uses an unknown push service');
  }
  await getDb().transaction(async (tx) => {
    await upsertSubscription(tx, {
      endpoint: request.endpoint,
      userId: session.userId,
      ...request.keys,
      muted: request.muted,
      tokenVersion: session.tokenVersion ?? 0,
      updatedAt: new Date(),
    });
    await deleteOldestSubscriptions(tx, session.userId, MAX_BROWSERS);
  });
}

type Subscription = Awaited<ReturnType<typeof listSubscriptions>>[number];

async function deliver(subscription: Subscription, notification: Notification) {
  const { userId: _, ttlSeconds = DEFAULT_TTL_SECONDS, ...payload } = notification;
  const result = await sendPush(subscription, JSON.stringify(payload), {
    ttlSeconds,
    urgency: payload.kind === 'attack' || payload.kind === 'test' ? 'high' : 'normal',
    topic: createHash('sha256').update(payload.tag).digest('base64url').slice(0, 32),
  });
  if (result === 'gone') await deleteSubscription(getDb(), subscription.endpoint);
  return result === 'sent';
}

/** Which of these players have a browser to notify; saves the callers' lookups for all others. */
export async function listNotifiableUsers(userIds: string[]): Promise<Set<string>> {
  if (!pushPublicKey() || userIds.length === 0) return new Set();
  return new Set((await listSubscriptions(getDb(), userIds)).map((row) => row.userId));
}

/**
 * Tells players outside the tab. Call it after the commit and without waiting: it never throws and
 * may take seconds.
 *
 * known-limit: a crash between commit and delivery loses the notification; add an outbox table once
 * that shows.
 */
export async function notify(notifications: Notification[]): Promise<void> {
  if (!pushPublicKey() || notifications.length === 0) return;
  try {
    const subscriptions = await listSubscriptions(getDb(), [
      ...new Set(notifications.map((notification) => notification.userId)),
    ]);
    await Promise.all(
      notifications.flatMap((notification) =>
        subscriptions
          .filter(
            ({ userId, muted }) =>
              userId === notification.userId && !muted.some((kind) => kind === notification.kind)
          )
          .map((subscription) => deliver(subscription, notification))
      )
    );
  } catch (error) {
    logger.error({ err: error }, 'Notifications failed');
  }
}

/** Sends a test to one own browser and says whether the push service took it. */
export async function sendTest(userId: string, endpoint: string): Promise<boolean> {
  const subscription = (await listSubscriptions(getDb(), [userId])).find(
    (row) => row.endpoint === endpoint
  );
  if (!subscription || !pushPublicKey()) {
    throw new AppError(ErrorCode.NOT_FOUND, 'This browser is not registered');
  }
  return deliver(subscription, {
    userId,
    kind: 'test',
    title: "Orion's Frontier",
    body: 'Notifications work in this browser.',
    tag: 'test',
    ttlSeconds: 60,
  });
}
