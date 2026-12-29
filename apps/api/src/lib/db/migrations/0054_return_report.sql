-- The latest absence of a player and the cargo lost to full storage, for the return report.
ALTER TABLE users ADD COLUMN away_since timestamp, ADD COLUMN away_until timestamp;
--> statement-breakpoint
ALTER TABLE spacecraft_trips ADD COLUMN cargo_lost jsonb;
