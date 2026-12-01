-- Beginner missions: progress is derived from game state; only claims are stored.
CREATE TABLE user_onboarding (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_key VARCHAR(64) NOT NULL,
  claimed_at TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mission_key)
);
--> statement-breakpoint
ALTER TABLE users ADD COLUMN onboarding_hidden_at TIMESTAMP;
