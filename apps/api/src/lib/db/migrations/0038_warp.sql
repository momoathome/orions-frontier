-- Warp Drive: the assignment keeps the player's choice, each trip whether it actually warped.
ALTER TABLE asteroid_assignments ADD COLUMN warp boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE spacecraft_trips ADD COLUMN warp boolean NOT NULL DEFAULT false;
