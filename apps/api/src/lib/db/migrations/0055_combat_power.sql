-- What each attacking ship type brought into the battle, research included, for the combat report.
ALTER TABLE combat_missions ADD COLUMN attacker_ship_attack jsonb;
