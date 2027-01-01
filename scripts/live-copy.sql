-- Removes everything personal and secret from a restored production dump. Run by live-copy.mjs before
-- the API may start. What players built, own and fly stays as it is.
\set ON_ERROR_STOP on
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'orions_frontier_live_copy' THEN
    RAISE EXCEPTION 'This script only runs on the live copy, not on %', current_database();
  END IF;
END $$;

-- Every column that can hold text is listed here, so a new one stops the copy until someone decides
-- whether it is personal. Columns below are cleaned further down; "game" ones hold keys and amounts.
CREATE TEMP TABLE known_columns (name text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO known_columns VALUES
  -- emptied tables
  ('admin_actions.action'), ('admin_actions.previous_name'), ('admin_actions.reason'),
  ('alliance_posts.body'), ('api_tokens.name'), ('api_tokens.token_hash'), ('direct_messages.body'),
  ('feedback.body'), ('logbook_entries.data'), ('logbook_entries.event_id'),
  ('logbook_entries.summary'), ('logbook_entries.type'), ('push_subscriptions.auth'),
  ('push_subscriptions.endpoint'), ('push_subscriptions.muted'), ('push_subscriptions.p256dh'),
  -- replaced values
  ('alliance_requests.message'), ('alliances.description'), ('alliances.name'), ('alliances.tag'),
  ('bot_controllers.last_reason'), ('sectors.seed'), ('stations.name'), ('users.email'),
  ('users.password_hash'), ('users.username'), ('world_missions.colony_name'),
  -- game
  ('alliance_members.role'), ('alliance_relations.kind'), ('alliance_relations.status'),
  ('alliance_requests.kind'), ('asteroid_assignments.spacecraft_key'),
  ('asteroid_assignments.status'), ('asteroid_veins.resource_key'), ('asteroid_veins.vein_type'),
  ('asteroids.kind'), ('asteroids.size'), ('bot_controllers.active_goal_target'),
  ('bot_controllers.active_goal_type'), ('bot_controllers.category_weights'),
  ('bot_controllers.last_action'), ('bot_controllers.profile'),
  ('bot_controllers.raid_blocked_owners'), ('bot_controllers.station_goals'),
  ('bot_controllers.strategy'), ('bot_controllers.strategy_version'),
  ('combat_missions.attacker_fleet'), ('combat_missions.attacker_ship_attack'),
  ('combat_missions.attacker_survivors'), ('combat_missions.defender_ship_losses'),
  ('combat_missions.loot'), ('combat_missions.scouting'), ('combat_missions.status'),
  ('combat_missions.winner'), ('daily_stats.totals'), ('mined_out_asteroids.kind'),
  ('page_visits.lang'), ('page_visits.page'), ('queued_jobs.key'), ('queued_jobs.kind'),
  ('queued_jobs.paid_cost'), ('sectors.features'), ('spacecraft_build_orders.spacecraft_key'),
  ('spacecraft_build_orders.unit_cost'), ('spacecraft_trips.cargo_lost'),
  ('spacecraft_trips.cargo_manifest'), ('spacecraft_trips.from_type'),
  ('spacecraft_trips.purpose'), ('spacecraft_trips.status'), ('spacecraft_trips.to_type'),
  ('station_buildings.building_key'), ('station_buildings.upgrade_paid_cost'),
  ('station_garrisons.fleet'), ('station_garrisons.status'), ('station_resources.resource_key'),
  ('station_spacecrafts.spacecraft_key'), ('transport_routes.resource_key'),
  ('transport_routes.spacecraft_key'), ('user_achievements.achievement_key'),
  ('user_contracts.reward'), ('user_contracts.target'), ('user_counters.key'), ('user_onboarding.mission_key'), ('user_research.paid_cost'),
  ('user_research.technology_key'), ('users.role'), ('users.status'), ('world_missions.cargo'),
  ('world_missions.mission_type'), ('world_missions.spacecraft_key'), ('world_missions.status');

DO $$
DECLARE
  unknown text;
BEGIN
  SELECT string_agg(table_name || '.' || column_name, ', ' ORDER BY table_name, column_name)
  INTO unknown
  FROM information_schema.columns
  WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'drizzle')
    AND table_schema NOT LIKE 'pg\_%'
    AND data_type NOT IN ('uuid', 'smallint', 'integer', 'bigint', 'numeric', 'real',
      'double precision', 'boolean', 'date', 'timestamp without time zone', 'timestamp with time zone')
    AND table_name || '.' || column_name NOT IN (SELECT name FROM known_columns);
  IF unknown IS NOT NULL THEN
    RAISE EXCEPTION 'Not listed in scripts/live-copy.sql, may be personal: %', unknown;
  END IF;
END $$;

TRUNCATE admin_actions, alliance_posts, api_tokens, direct_messages, feedback, logbook_entries,
  push_subscriptions;

-- Bots keep their generated names; their address marks them as bots.
CREATE TEMP TABLE humans ON COMMIT DROP AS
SELECT id, row_number() OVER (ORDER BY created_at, id) AS number
FROM users
WHERE email NOT LIKE '%@system.invalid';

-- Two steps, because a player may already be called "Player 1".
UPDATE users SET username = users.id::text FROM humans WHERE humans.id = users.id;
UPDATE users
SET username = 'Player ' || humans.number,
    email = 'player-' || humans.number
      || CASE WHEN email LIKE '%@deleted.invalid' THEN '@deleted.invalid' ELSE '@live-copy.test' END
FROM humans
WHERE humans.id = users.id;
-- Not a bcrypt hash, so nobody can log in with it. The API sets the admin's local password.
UPDATE users SET password_hash = '!', token_version = token_version + 1;

UPDATE stations
SET name = 'Player ' || numbered.owner || ' Station ' || numbered.number
FROM (
  SELECT stations.id, humans.number AS owner,
    row_number() OVER (PARTITION BY stations.user_id ORDER BY stations.created_at, stations.id) AS number
  FROM stations JOIN humans ON humans.id = stations.user_id
) AS numbered
WHERE numbered.id = stations.id;
UPDATE world_missions SET colony_name = 'Colony' WHERE colony_name IS NOT NULL;

UPDATE alliances SET name = left(id::text, 32), tag = '!' || left(md5(id::text), 4);
UPDATE alliances
SET name = 'Alliance ' || numbered.number, tag = 'A' || numbered.number, description = ''
FROM (SELECT id, row_number() OVER (ORDER BY created_at, id) AS number FROM alliances) AS numbered
WHERE numbered.id = alliances.id;
UPDATE alliance_requests SET message = '';
UPDATE bot_controllers SET last_reason = NULL;
-- Contains the secret production world seed.
UPDATE sectors SET seed = 'live-copy:' || sector_x || ':' || sector_y;

COMMIT;

-- Deleted and overwritten rows would otherwise stay readable in the database and log files.
VACUUM FULL;
SELECT pg_switch_wal() \g /dev/null
CHECKPOINT;
