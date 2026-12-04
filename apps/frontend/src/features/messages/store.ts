import { reactive } from 'vue';
import type {
  BlockedUser,
  Conversation,
  ConversationList,
  DirectMessage,
  RealtimeEvents,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { guarded } from '../../shared/lib/live.js';

const state = reactive<{
  list: ConversationList;
  viewOpen: boolean;
  /** The open conversation; `username` shows before it has loaded. */
  active: { userId: string; username: string } | null;
  conversation: Conversation | null;
  blocks: BlockedUser[];
}>({
  list: { unread: 0, conversations: [] },
  viewOpen: false,
  active: null,
  conversation: null,
  blocks: [],
});

const refreshConversations = () =>
  guarded(async () => {
    state.list = await apiClient.get<ConversationList>('/me/conversations');
  });

async function loadConversation(userId: string): Promise<void> {
  const conversation = await apiClient.get<Conversation>(`/me/conversations/${userId}`);
  if (state.active?.userId !== userId) return;
  state.conversation = conversation;
  if (conversation.messages.some((m) => !m.fromMe)) {
    await apiClient.post(`/me/conversations/${userId}/read`);
    await refreshConversations();
  }
}

async function selectConversation(userId: string, username: string): Promise<void> {
  state.active = { userId, username };
  state.conversation = null;
  await loadConversation(userId);
}

/** Opens the inbox, optionally straight into the conversation with one player. */
function openView(user?: { userId: string; username: string }): void {
  state.viewOpen = true;
  void refreshConversations();
  if (user) void selectConversation(user.userId, user.username);
}

function closeView(): void {
  state.viewOpen = false;
  state.active = null;
  state.conversation = null;
}

async function loadOlder(): Promise<void> {
  const current = state.conversation;
  const oldest = current?.messages.at(-1);
  if (!current || !oldest) return;
  const page = await apiClient.get<Conversation>(`/me/conversations/${current.user.id}`, {
    params: { before: oldest.createdAt },
  });
  if (state.conversation !== current) return;
  current.messages.push(...page.messages);
  current.hasMore = page.hasMore;
}

/** Throws the API error, so the composer can show it and keep the text. */
async function send(body: string): Promise<void> {
  const userId = state.active?.userId;
  if (!userId) return;
  const message = await apiClient.post<DirectMessage>(`/me/conversations/${userId}/messages`, {
    body,
  });
  if (state.active?.userId === userId) state.conversation?.messages.unshift(message);
  await refreshConversations();
}

async function setBlocked(userId: string, blocked: boolean): Promise<void> {
  const path = `/me/blocks/${userId}`;
  state.blocks = blocked
    ? await apiClient.put<BlockedUser[]>(path)
    : await apiClient.delete<BlockedUser[]>(path);
  await refreshConversations();
  if (state.active?.userId === userId) await loadConversation(userId);
}

const refreshBlocks = () =>
  guarded(async () => {
    state.blocks = await apiClient.get<BlockedUser[]>('/me/blocks');
  });

function onMessageReceived(event: RealtimeEvents['message_received']): void {
  if (state.viewOpen && state.active?.userId === event.fromUserId) {
    void loadConversation(event.fromUserId);
  } else {
    void refreshConversations();
  }
}

const messagesStore = reactive({
  state,
  refreshConversations,
  refreshBlocks,
  openView,
  closeView,
  selectConversation,
  loadOlder,
  send,
  setBlocked,
  onMessageReceived,
});

export const useMessagesStore = () => messagesStore;
