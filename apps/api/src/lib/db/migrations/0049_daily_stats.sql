-- One row of sums per day, without names, for the history behind the admin panel.
CREATE TABLE daily_stats (
  day date PRIMARY KEY,
  totals jsonb NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
-- Asteroids mined out per day and kind, counted where they are deleted.
CREATE TABLE mined_out_asteroids (
  day date NOT NULL,
  kind varchar(16) NOT NULL,
  asteroids integer NOT NULL,
  units bigint NOT NULL,
  PRIMARY KEY (day, kind)
);
