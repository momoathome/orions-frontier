-- Public sector scenery (star). Sectors created before this stay empty: known-limit
-- until the world is regenerated before the first deploy.
ALTER TABLE "sectors" ADD COLUMN "features" jsonb DEFAULT '{}'::jsonb NOT NULL;
