-- Admins can give a station resources and ships, and tell all players something.
ALTER TABLE admin_actions ADD COLUMN granted jsonb;
--> statement-breakpoint
CREATE TABLE announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title varchar(120) NOT NULL,
  body varchar(4000) NOT NULL,
  banner_until timestamp NOT NULL,
  created_at timestamp NOT NULL
);
