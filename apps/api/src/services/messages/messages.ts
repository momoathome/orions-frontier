import { MESSAGES } from '@orions-frontier/game-config';
import {
  AppError,
  type BlockedUser,
  type Conversation,
  type ConversationList,
  type DirectMessage,
  ErrorCode,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { notify } from '../notifications/index.js';
import { findUserById } from '../auth/index.js';
import {
  countUnreadBySender,
  deleteBlock,
  insertBlock,
  insertMessage,
  isBlocked,
  listBlocks,
  listConversationMessages,
  listLatestPerPartner,
  markConversationRead,
  pruneConversation,
} from './repositories/direct-messages.js';

const fail = (code: ErrorCode, message: string, reason?: string): never => {
  throw new AppError(code, message, reason ? { reason } : undefined);
};

/** The other player of a conversation: an existing account, never yourself. */
async function requirePartner(userId: string, otherId: string) {
  if (otherId === userId) fail(ErrorCode.VALIDATION_ERROR, 'You cannot message yourself', 'self');
  const other = await findUserById(otherId);
  return other ?? fail(ErrorCode.NOT_FOUND, 'Player not found');
}

const preview = (body: string) =>
  body.length > MESSAGES.PREVIEW ? `${body.slice(0, MESSAGES.PREVIEW - 1)}…` : body;

// known-limit: lists every conversation of the player; page it once inboxes grow past a few hundred.
export async function listConversations(userId: string): Promise<ConversationList> {
  const db = getDb();
  const [latest, unreadRows] = await Promise.all([
    listLatestPerPartner(db, userId),
    countUnreadBySender(db, userId),
  ]);
  const unreadBy = new Map(unreadRows.map((row) => [row.senderId, row.unread]));
  const conversations = latest
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((row) => ({
      userId: row.partnerId,
      username: row.username,
      preview: preview(row.body),
      lastAt: row.createdAt.toISOString(),
      lastFromMe: row.senderId === userId,
      unread: unreadBy.get(row.partnerId) ?? 0,
    }));
  return { unread: conversations.reduce((sum, c) => sum + c.unread, 0), conversations };
}

/** Messages of a blocked player stay hidden until they are unblocked. */
export async function getConversation(
  userId: string,
  otherId: string,
  before?: Date
): Promise<Conversation> {
  const other = await requirePartner(userId, otherId);
  const db = getDb();
  const blocked = await isBlocked(db, userId, otherId);
  const rows = blocked
    ? []
    : await listConversationMessages(db, userId, otherId, MESSAGES.PAGE + 1, before);
  return {
    user: { id: other.id, username: other.username, blocked },
    messages: rows.slice(0, MESSAGES.PAGE).map((row) => toMessage(userId, row)),
    hasMore: rows.length > MESSAGES.PAGE,
  };
}

const toMessage = (
  userId: string,
  row: { id: string; senderId: string; body: string; createdAt: Date }
): DirectMessage => ({
  id: row.id,
  fromMe: row.senderId === userId,
  body: row.body,
  createdAt: row.createdAt.toISOString(),
});

export async function sendMessage(
  userId: string,
  otherId: string,
  input: { body: string },
  now = gameNow()
): Promise<DirectMessage> {
  const body = input.body.trim();
  if (body.length === 0 || body.length > MESSAGES.BODY_MAX) {
    fail(ErrorCode.VALIDATION_ERROR, `Message must be 1–${MESSAGES.BODY_MAX} characters`);
  }
  const other = await requirePartner(userId, otherId);
  if (other.status !== 'active') fail(ErrorCode.NOT_FOUND, 'Player not found');
  if (other.role === 'bot') fail(ErrorCode.FORBIDDEN, 'Bots do not read messages', 'bot');
  const row = await getDb().transaction(async (tx) => {
    if (await isBlocked(tx, userId, otherId)) {
      fail(ErrorCode.FORBIDDEN, 'Unblock this player to write to them', 'unblock_first');
    }
    if (await isBlocked(tx, otherId, userId)) {
      fail(ErrorCode.FORBIDDEN, 'This player does not accept your messages', 'blocked');
    }
    const message = await insertMessage(tx, {
      senderId: userId,
      recipientId: otherId,
      body,
      createdAt: now,
    });
    await pruneConversation(tx, userId, otherId, MESSAGES.KEPT_PER_PAIR);
    return message;
  });
  const sender = await findUserById(userId);
  publishUserEvent(otherId, 'message_received', {
    messageId: row.id,
    fromUserId: userId,
    fromUsername: sender?.username ?? '',
  });
  void notify([
    {
      userId: otherId,
      kind: 'message',
      title: `Message from ${sender?.username ?? 'a player'}`,
      body: 'Click to read it.',
      tag: `message:${userId}`,
      target: { view: 'messages', id: userId },
    },
  ]);
  return toMessage(userId, row);
}

export async function readConversation(userId: string, otherId: string, now = gameNow()) {
  await requirePartner(userId, otherId);
  await markConversationRead(getDb(), userId, otherId, now);
}

export async function getBlockedUsers(userId: string): Promise<BlockedUser[]> {
  const rows = await listBlocks(getDb(), userId);
  return rows.map((row) => ({ ...row, since: row.since.toISOString() }));
}

export async function blockUser(userId: string, otherId: string, now = gameNow()) {
  await requirePartner(userId, otherId);
  await insertBlock(getDb(), userId, otherId, now);
  return getBlockedUsers(userId);
}

export async function unblockUser(userId: string, otherId: string) {
  await requirePartner(userId, otherId);
  await deleteBlock(getDb(), userId, otherId);
  return getBlockedUsers(userId);
}
