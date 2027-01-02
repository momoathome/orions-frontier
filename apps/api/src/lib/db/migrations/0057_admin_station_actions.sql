-- Admins can rename and move stations; the log keeps which one, and its old name or position, but no
-- reason.
ALTER TABLE admin_actions
  ALTER COLUMN previous_name TYPE varchar(128),
  ALTER COLUMN reason DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE admin_actions
  ADD COLUMN station_id uuid REFERENCES stations(id),
  ADD COLUMN previous_x integer,
  ADD COLUMN previous_y integer;
