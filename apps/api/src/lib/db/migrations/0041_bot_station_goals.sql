-- Bots pursue one goal per station: the home station keeps the goal columns, every further
-- station its own goal here, keyed by station id.
ALTER TABLE bot_controllers ADD COLUMN station_goals jsonb NOT NULL DEFAULT '{}'::jsonb;
