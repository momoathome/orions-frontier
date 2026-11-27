-- Test data only (docs/sector-expansion.md §8): the world is regenerated with one sector type.
TRUNCATE TABLE
  asteroid_assignments, asteroid_veins, asteroids, bot_controllers, combat_missions,
  debris_fields, logbook_entries, queued_jobs, salvage_missions, sectors, spacecraft_build_orders,
  spacecraft_trips, spawn_slots, station_buildings, station_resources, station_spacecrafts,
  stations, user_research, users, world_missions
  CASCADE;
--> statement-breakpoint
DROP INDEX IF EXISTS sectors_role_idx;
--> statement-breakpoint
ALTER TABLE sectors DROP COLUMN role;
--> statement-breakpoint
ALTER TABLE spawn_slots DROP COLUMN slot_type;
