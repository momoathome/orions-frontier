import { z } from 'zod';

export const DirectMessageSchema = z
  .object({
    id: z.string(),
    fromMe: z.boolean(),
    body: z.string(),
    createdAt: z.iso.datetime(),
  })
  .meta({
    id: 'DirectMessage',
    description: 'One private message, seen by one of its two players.',
  });
export type DirectMessage = z.infer<typeof DirectMessageSchema>;

export const ConversationSummarySchema = z
  .object({
    userId: z.string(),
    username: z.string(),
    preview: z.string().describe('Start of the newest message.'),
    lastAt: z.iso.datetime(),
    lastFromMe: z.boolean(),
    unread: z.number().int(),
  })
  .meta({ id: 'ConversationSummary' });
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

export const ConversationListSchema = z
  .object({
    unread: z.number().int().describe('Unread messages in all conversations.'),
    conversations: z.array(ConversationSummarySchema),
  })
  .meta({
    id: 'ConversationList',
    description: 'Newest conversation first; blocked players are left out.',
  });
export type ConversationList = z.infer<typeof ConversationListSchema>;

export const ConversationSchema = z
  .object({
    user: z.object({
      id: z.string(),
      username: z.string(),
      blocked: z.boolean().describe('You block this player; their messages stay hidden.'),
    }),
    messages: z.array(DirectMessageSchema).describe('Newest first.'),
    hasMore: z.boolean(),
  })
  .meta({ id: 'Conversation' });
export type Conversation = z.infer<typeof ConversationSchema>;

export const SendMessageSchema = z.object({ body: z.string().max(4_000) });

export const BlockedUserSchema = z
  .object({ userId: z.string(), username: z.string(), since: z.iso.datetime() })
  .meta({ id: 'BlockedUser' });
export type BlockedUser = z.infer<typeof BlockedUserSchema>;
