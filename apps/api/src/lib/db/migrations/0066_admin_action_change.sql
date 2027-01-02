-- What an admin changed, as old and new values; only of the settings and the strength of bots.
ALTER TABLE admin_actions ADD COLUMN change jsonb;
