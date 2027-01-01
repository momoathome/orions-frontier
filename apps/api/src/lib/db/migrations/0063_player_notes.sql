-- What the operator writes down about a player; deleted after a year or with the account.
CREATE TABLE player_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body varchar(1000) NOT NULL,
  created_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX player_notes_user_id_idx ON player_notes (user_id);
