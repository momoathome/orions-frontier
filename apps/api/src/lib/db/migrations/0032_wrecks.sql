-- Generated wrecks are asteroids of their own kind; salvagers recover them. Sectors created before
-- this have no wrecks: known-limit until the world is regenerated before the first deploy.
ALTER TABLE asteroids DROP CONSTRAINT asteroids_kind_valid;
--> statement-breakpoint
ALTER TABLE asteroids ADD CONSTRAINT asteroids_kind_valid
  CHECK (kind IN ('asteroid', 'debris', 'freighter', 'ruin', 'megastructure'));
