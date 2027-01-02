-- The Hangar becomes the Dock for civilian ships; a new Hangar houses the warships. Running upgrades
-- and waiting jobs move along with the renamed building. Nobody starts above a limit: each level
-- holds the crew of every ship, docked, away or in the build queue, Fleet Coordination included.
UPDATE station_buildings
SET building_key = 'dock', updated_at = now()
WHERE building_key = 'hangar';
--> statement-breakpoint
UPDATE queued_jobs
SET key = 'dock'
WHERE kind = 'building' AND key = 'hangar';
--> statement-breakpoint
-- Crew, capacities and research bonus as the game rules have them at this release; double precision
-- rounds like the game does. known-limit: level 20 is the cap even if a fleet needs more.
CREATE TEMPORARY TABLE crew_building_levels ON COMMIT DROP AS
WITH ship_types (spacecraft_key, building_key, crew) AS (
  VALUES
    ('mole', 'dock', 2),
    ('titan', 'dock', 6),
    ('collector', 'dock', 2),
    ('reclaimer', 'dock', 8),
    ('courier', 'dock', 2),
    ('hauler', 'dock', 6),
    ('settler', 'dock', 10),
    ('merlin', 'hangar', 1),
    ('comet', 'hangar', 2),
    ('javelin', 'hangar', 3),
    ('sentinel', 'hangar', 4),
    ('ares', 'hangar', 10),
    ('hammer', 'hangar', 12),
    ('nova', 'hangar', 14),
    ('horus', 'hangar', 30),
    ('reaper', 'hangar', 60)
),
ships AS (
  SELECT station_id, spacecraft_key, amount FROM station_spacecrafts
  UNION ALL
  SELECT station_id, spacecraft_key, amount FROM spacecraft_build_orders
),
crew_used AS (
  SELECT ships.station_id, ship_types.building_key, sum(ships.amount * ship_types.crew) AS crew
  FROM ships
  JOIN ship_types USING (spacecraft_key)
  GROUP BY ships.station_id, ship_types.building_key
),
capacities AS (
  SELECT
    building_key,
    level,
    floor(
      (10 + level * 10 + (level - 1) * (level - 1))::double precision
        * factor
        * (1::double precision + (level - 1) * 0.1::double precision)
    ) AS places
  FROM generate_series(1, 20) AS level
  CROSS JOIN (
    VALUES ('dock', 1.1::double precision), ('hangar', 1::double precision)
  ) AS factors (building_key, factor)
)
SELECT
  stations.id AS station_id,
  buildings.building_key,
  coalesce(
    (
      SELECT min(capacities.level)
      FROM capacities
      WHERE capacities.building_key = buildings.building_key
        AND floor(
          capacities.places
            * (1::double precision + coalesce(user_research.level, 0) * 5 / 100::double precision)
        ) >= coalesce(crew_used.crew, 0)
    ),
    20
  ) AS level
FROM stations
CROSS JOIN (VALUES ('dock'), ('hangar')) AS buildings (building_key)
LEFT JOIN crew_used
  ON crew_used.station_id = stations.id AND crew_used.building_key = buildings.building_key
LEFT JOIN user_research
  ON user_research.user_id = stations.user_id
  AND user_research.technology_key = 'fleet_coordination';
--> statement-breakpoint
-- Waiting jobs of a raised Dock no longer follow its level; the queue refunds and drops them.
UPDATE station_buildings
SET level = needed.level, updated_at = now()
FROM crew_building_levels AS needed
WHERE needed.station_id = station_buildings.station_id
  AND needed.building_key = 'dock'
  AND station_buildings.building_key = 'dock'
  AND station_buildings.level < needed.level;
--> statement-breakpoint
INSERT INTO station_buildings (station_id, building_key, level, created_at, updated_at)
SELECT station_id, building_key, level, now(), now()
FROM crew_building_levels
WHERE building_key = 'hangar';
