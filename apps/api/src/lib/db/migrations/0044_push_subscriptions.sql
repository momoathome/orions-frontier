-- Browsers that get notifications outside the tab.
CREATE TABLE push_subscriptions (
  endpoint varchar(1000) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh varchar(100) NOT NULL,
  auth varchar(40) NOT NULL,
  muted jsonb NOT NULL DEFAULT '[]'::jsonb,
  token_version integer NOT NULL,
  updated_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);
