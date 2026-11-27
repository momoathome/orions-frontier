-- Expeditions fly a Voyager drone and colonies a settler (docs/sector-expansion.md §5-6): both are
-- one way and bind no fleet row. Ships held by missions under way go back to their station.
UPDATE station_spacecrafts AS fleet
SET locked_amount = greatest(fleet.locked_amount - held.amount, 0)
FROM (
  SELECT station_spacecraft_id, count(*)::int AS amount
  FROM world_missions
  WHERE status IN ('traveling', 'returning')
  GROUP BY station_spacecraft_id
) AS held
WHERE fleet.id = held.station_spacecraft_id;
--> statement-breakpoint
UPDATE world_missions SET status = 'arrived' WHERE status = 'returning';
--> statement-breakpoint
-- An old colonization has no slot to land on.
UPDATE world_missions SET status = 'cancelled'
WHERE mission_type = 'colonization' AND status = 'traveling';
--> statement-breakpoint
ALTER TABLE world_missions DROP COLUMN station_spacecraft_id;
--> statement-breakpoint
ALTER TABLE world_missions
  ADD COLUMN target_slot_id uuid REFERENCES spawn_slots(id) ON DELETE SET NULL,
  ADD COLUMN cargo jsonb;
--> statement-breakpoint
CREATE UNIQUE INDEX world_missions_traveling_slot_unique
  ON world_missions (target_slot_id) WHERE status = 'traveling';
