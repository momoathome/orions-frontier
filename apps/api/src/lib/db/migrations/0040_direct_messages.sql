-- Private messages between players; a conversation is the pair, pruned to the newest messages.
CREATE TABLE direct_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body VARCHAR(2000) NOT NULL,
  created_at TIMESTAMP NOT NULL,
  read_at TIMESTAMP,
  CONSTRAINT direct_messages_not_self CHECK (sender_id <> recipient_id)
);
--> statement-breakpoint
CREATE INDEX direct_messages_unread_idx ON direct_messages (recipient_id, read_at);
--> statement-breakpoint
CREATE INDEX direct_messages_pair_idx ON direct_messages (
  least(sender_id, recipient_id),
  greatest(sender_id, recipient_id),
  created_at DESC
);
--> statement-breakpoint
CREATE TABLE user_blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id)
);
