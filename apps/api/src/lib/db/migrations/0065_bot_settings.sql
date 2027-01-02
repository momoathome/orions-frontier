-- How new bots arrive; one row that the operator changes in the admin panel.
CREATE TABLE bot_settings (
  id smallint PRIMARY KEY DEFAULT 1 CONSTRAINT bot_settings_single_row CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT true,
  interval_minutes integer NOT NULL DEFAULT 720,
  near_players_share integer NOT NULL DEFAULT 75,
  max_bots integer NOT NULL DEFAULT 100,
  weak_share integer NOT NULL DEFAULT 60,
  even_share integer NOT NULL DEFAULT 30,
  strong_share integer NOT NULL DEFAULT 10,
  arrivals integer NOT NULL DEFAULT 0,
  next_arrival_at timestamp
);
--> statement-breakpoint
INSERT INTO bot_settings DEFAULT VALUES;
