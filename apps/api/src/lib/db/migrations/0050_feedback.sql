-- Messages of players to the operator, read in the admin panel.
CREATE TABLE feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body varchar(2000) NOT NULL,
  may_ask_back boolean NOT NULL,
  created_at timestamp NOT NULL,
  done_at timestamp
);
--> statement-breakpoint
CREATE INDEX feedback_user_id_idx ON feedback (user_id);
