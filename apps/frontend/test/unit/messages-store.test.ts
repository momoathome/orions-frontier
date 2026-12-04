import { afterEach, expect, test, vi } from 'vitest';
import type { Conversation, ConversationList } from '@orions-frontier/shared';
import { useMessagesStore } from '../../src/features/messages/store';

const at = '2026-12-03T10:00:00.000Z';
const summary = (unread: number): ConversationList => ({
  unread,
  conversations: [
    { userId: 'u-2', username: 'rival', preview: 'Truce?', lastAt: at, lastFromMe: false, unread },
  ],
});
const thread: Conversation = {
  user: { id: 'u-2', username: 'rival', blocked: false },
  messages: [{ id: 'm-1', fromMe: false, body: 'Truce?', createdAt: at }],
  hasMore: false,
};

/** Answers by path; `read` flips the server's unread count to zero. */
function serveInbox() {
  let unread = 0;
  const fetchMock = vi.fn((url: URL, init: RequestInit) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/read') && init.method === 'POST') unread = 0;
    const body = path.endsWith('/me/conversations')
      ? summary(unread)
      : path.endsWith('/me/conversations/u-2')
        ? thread
        : null;
    return Promise.resolve(
      body ? new Response(JSON.stringify(body)) : new Response(null, { status: 204 })
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return { receive: () => (unread += 1), fetchMock };
}

afterEach(() => vi.unstubAllGlobals());

test('a received message raises the unread count until its conversation is opened', async () => {
  const messages = useMessagesStore();
  const server = serveInbox();

  server.receive();
  messages.onMessageReceived({ messageId: 'm-1', fromUserId: 'u-2', fromUsername: 'rival' });
  await vi.waitFor(() => {
    expect(messages.state.list.unread).toBe(1);
  });

  messages.openView({ userId: 'u-2', username: 'rival' });
  await vi.waitFor(() => {
    expect(messages.state.conversation?.messages).toHaveLength(1);
  });
  await vi.waitFor(() => {
    expect(messages.state.list.unread).toBe(0);
  });
  expect(
    server.fetchMock.mock.calls.some(
      ([url, init]) => new URL(url).pathname.endsWith('/u-2/read') && init.method === 'POST'
    )
  ).toBe(true);
});
