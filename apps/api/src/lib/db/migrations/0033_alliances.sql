-- Alliances: one membership per player (user_id is the key), requests expire, tag and name are
-- unique regardless of case.
CREATE TABLE alliances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tag varchar(5) NOT NULL,
  name varchar(32) NOT NULL,
  description varchar(2000) NOT NULL DEFAULT '',
  created_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX alliances_tag_lower_unique ON alliances (lower(tag));
--> statement-breakpoint
CREATE UNIQUE INDEX alliances_name_lower_unique ON alliances (lower(name));
--> statement-breakpoint
CREATE TABLE alliance_members (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  alliance_id uuid NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  role varchar(16) NOT NULL CONSTRAINT alliance_members_role_valid
    CHECK (role IN ('founder', 'officer', 'member')),
  joined_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX alliance_members_alliance_idx ON alliance_members (alliance_id);
--> statement-breakpoint
CREATE UNIQUE INDEX alliance_members_one_founder ON alliance_members (alliance_id)
  WHERE role = 'founder';
--> statement-breakpoint
CREATE TABLE alliance_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alliance_id uuid NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind varchar(16) NOT NULL CONSTRAINT alliance_requests_kind_valid
    CHECK (kind IN ('application', 'invitation')),
  message varchar(500) NOT NULL DEFAULT '',
  created_at timestamp NOT NULL,
  expires_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX alliance_requests_alliance_user_unique ON alliance_requests (alliance_id, user_id);
--> statement-breakpoint
CREATE INDEX alliance_requests_user_idx ON alliance_requests (user_id);
--> statement-breakpoint
ALTER TABLE users ADD COLUMN last_seen_at timestamp;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN alliance_left_at timestamp;
