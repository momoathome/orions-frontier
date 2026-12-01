-- Alliance board: members-only posts, the newest 200 are kept; circulars at most once an hour.
CREATE TABLE alliance_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alliance_id uuid NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body varchar(2000) NOT NULL,
  circular boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX alliance_posts_alliance_created_idx ON alliance_posts (alliance_id, created_at DESC);
--> statement-breakpoint
ALTER TABLE alliances ADD COLUMN last_circular_at timestamp;
