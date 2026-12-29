-- Whether a drone or settler flew at warp speed, as on spacecraft_trips; the map shows it.
ALTER TABLE world_missions ADD COLUMN warp boolean NOT NULL DEFAULT false;
