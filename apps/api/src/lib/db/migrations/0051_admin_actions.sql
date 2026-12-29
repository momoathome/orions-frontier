-- What an admin did to a player's account and why; deleted with the account.
CREATE TABLE admin_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES users(id),
  user_id uuid NOT NULL REFERENCES users(id),
  action varchar(16) NOT NULL,
  reason varchar(500) NOT NULL,
  previous_name varchar(50),
  created_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX admin_actions_user_id_idx ON admin_actions (user_id);
