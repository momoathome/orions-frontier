-- Which days a player was in the game, kept for 90 days, and the lasting sums without names.
CREATE TABLE player_activity (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  PRIMARY KEY (user_id, day)
);
--> statement-breakpoint
CREATE INDEX player_activity_day_idx ON player_activity (day);
--> statement-breakpoint
CREATE TABLE activity_totals (
  signup_day date NOT NULL,
  day date NOT NULL,
  players integer NOT NULL,
  PRIMARY KEY (signup_day, day)
);
--> statement-breakpoint
-- Whether an optional mission was claimed undone; null for claims from before this column.
ALTER TABLE user_onboarding ADD COLUMN skipped boolean;
