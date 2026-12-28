-- What a logbook entry says, as data for tools; entries from before stay null.
ALTER TABLE logbook_entries ADD COLUMN data jsonb;
--> statement-breakpoint
-- The game calls its players commanders everywhere now.
UPDATE users
SET username = 'Deleted commander' || substr(username, length('Deleted pilot') + 1)
WHERE email LIKE '%@deleted.invalid' AND username LIKE 'Deleted pilot %';
