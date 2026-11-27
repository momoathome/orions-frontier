-- Salvagers now mine debris asteroids on the mining path (0028); the old salvage tables and
-- trip values go away. Open debris fields are not carried over (decided: no data migration).
-- Collectors still out on a salvage mission come home: their lock is released, the cargo is lost.
UPDATE station_spacecrafts ss
SET locked_amount = greatest(0, ss.locked_amount - m.amount)
FROM salvage_missions m
WHERE m.station_spacecraft_id = ss.id AND m.status <> 'resolved';
--> statement-breakpoint
DROP TABLE salvage_missions;
--> statement-breakpoint
DELETE FROM spacecraft_trips
WHERE purpose IN ('salvage', 'salvage_return') OR from_type = 'debris' OR to_type = 'debris';
--> statement-breakpoint
DELETE FROM logbook_entries WHERE type = 'salvage_completed';
--> statement-breakpoint
DROP TABLE debris_fields;
--> statement-breakpoint
ALTER TYPE trip_purpose RENAME TO trip_purpose_old;
--> statement-breakpoint
CREATE TYPE trip_purpose AS ENUM ('mine', 'mining_return', 'combat', 'combat_return', 'relocate');
--> statement-breakpoint
ALTER TABLE spacecraft_trips
  ALTER COLUMN purpose TYPE trip_purpose USING purpose::text::trip_purpose;
--> statement-breakpoint
DROP TYPE trip_purpose_old;
--> statement-breakpoint
ALTER TYPE trip_endpoint_type RENAME TO trip_endpoint_type_old;
--> statement-breakpoint
CREATE TYPE trip_endpoint_type AS ENUM ('station', 'asteroid');
--> statement-breakpoint
ALTER TABLE spacecraft_trips
  ALTER COLUMN from_type TYPE trip_endpoint_type USING from_type::text::trip_endpoint_type,
  ALTER COLUMN to_type TYPE trip_endpoint_type USING to_type::text::trip_endpoint_type;
--> statement-breakpoint
DROP TYPE trip_endpoint_type_old;
