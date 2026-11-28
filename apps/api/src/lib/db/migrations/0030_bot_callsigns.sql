-- Renames legacy bots (orion-bot-<player>-<n>) to callsigns like the ones provisioning now gives
-- new bots. Each bot gets a free name from the 40 x 90 callsign grid in a fixed, shuffled order.
-- Then every bot station takes its owner's callsign: oldest first, colonies numbered II, III, ...
WITH callsigns(callsign) AS (
  SELECT unnest(ARRAY[
    'Kestrel', 'Falcon', 'Heron', 'Osprey', 'Raven', 'Wren', 'Condor', 'Merlin',
    'Talon', 'Anvil', 'Flint', 'Cobalt', 'Granite', 'Basalt', 'Quarry', 'Bastion',
    'Atlas', 'Vega', 'Rigel', 'Lyra', 'Draco', 'Nova', 'Pulsar', 'Halo',
    'Ember', 'Frost', 'Drift', 'Static', 'Ridge', 'Harbor', 'Beacon', 'Lantern',
    'Nomad', 'Ranger', 'Warden', 'Pilgrim', 'Rook', 'Bishop', 'Mason', 'Tinker'
  ])
),
free_names AS (
  SELECT name, row_number() OVER (ORDER BY md5(name)) AS rn
  FROM (
    SELECT callsign || '-' || number AS name
    FROM callsigns CROSS JOIN generate_series(10, 99) AS number
  ) AS grid
  WHERE NOT EXISTS (SELECT 1 FROM "users" u WHERE lower(u."username") = lower(grid.name))
),
legacy_bots AS (
  SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS rn
  FROM "users"
  WHERE "role" = 'bot'
    AND "username" LIKE 'orion-bot-%'
    AND "email" LIKE 'orion-bot-%@system.invalid'
)
UPDATE "users" u
SET "username" = free_names.name
FROM legacy_bots
JOIN free_names USING (rn)
WHERE u."id" = legacy_bots."id";
--> statement-breakpoint
WITH ranked AS (
  SELECT s."id", u."username", row_number() OVER (PARTITION BY s."user_id" ORDER BY s."created_at", s."id") AS n
  FROM "stations" s
  JOIN "users" u ON u."id" = s."user_id"
  WHERE u."role" = 'bot' AND s."destroyed_at" IS NULL
)
UPDATE "stations" s
SET "name" = CASE WHEN ranked.n = 1 THEN ranked."username" ELSE ranked."username" || ' ' || to_char(ranked.n, 'FMRN') END
FROM ranked
WHERE s."id" = ranked."id";
