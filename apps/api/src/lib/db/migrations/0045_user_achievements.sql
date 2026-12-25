-- Account-wide progress and unlocked achievements. No foreign key to users: see the schema file.
CREATE TABLE user_counters (
  user_id uuid NOT NULL,
  key varchar(32) NOT NULL,
  value bigint NOT NULL,
  PRIMARY KEY (user_id, key)
);
--> statement-breakpoint
CREATE TABLE user_achievements (
  user_id uuid NOT NULL,
  achievement_key varchar(32) NOT NULL,
  tier integer NOT NULL,
  unlocked_at timestamp NOT NULL,
  seen_at timestamp,
  PRIMARY KEY (user_id, achievement_key, tier)
);
