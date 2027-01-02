-- Bombers can aim at buildings and the station defense. Every station starts undamaged, and its
-- levels today are the highest it is known to have had: up to them a repair costs half.
ALTER TABLE station_buildings
  ADD COLUMN peak_level integer NOT NULL DEFAULT 0,
  ADD COLUMN damage double precision NOT NULL DEFAULT 0,
  ADD COLUMN damaged_at timestamp;
--> statement-breakpoint
UPDATE station_buildings SET peak_level = level;
--> statement-breakpoint
-- The four defense upgrades are one target and share their leftover damage.
ALTER TABLE stations
  ADD COLUMN defense_damage double precision NOT NULL DEFAULT 0,
  ADD COLUMN defense_damaged_at timestamp;
--> statement-breakpoint
-- Earlier attacks have no target: finished ones keep showing only their integrity damage.
ALTER TABLE combat_missions
  ADD COLUMN bomb_target varchar(32),
  ADD COLUMN levels_lost jsonb,
  ADD COLUMN leftover_damage integer;
--> statement-breakpoint
-- Miners and routes the damaged Dock has no room for wait docked and keep their job.
ALTER TABLE asteroid_assignments
  ADD COLUMN waiting_amount integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT asteroid_assignments_waiting_amount_valid
    CHECK (waiting_amount >= 0 AND waiting_amount <= assigned_amount);
--> statement-breakpoint
CREATE INDEX asteroid_assignments_waiting_idx ON asteroid_assignments (station_id)
  WHERE waiting_amount > 0;
--> statement-breakpoint
ALTER TABLE transport_routes ADD COLUMN waiting boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE INDEX transport_routes_waiting_idx ON transport_routes (from_station_id) WHERE waiting;
