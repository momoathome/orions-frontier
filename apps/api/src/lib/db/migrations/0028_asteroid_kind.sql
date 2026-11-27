-- Battle debris becomes an asteroid that salvagers mine like miners mine asteroids
-- (docs/world-features-plan.md, slice 2).
ALTER TABLE asteroids ADD COLUMN kind varchar(16) NOT NULL DEFAULT 'asteroid';
--> statement-breakpoint
ALTER TABLE asteroids ADD CONSTRAINT asteroids_kind_valid CHECK (kind IN ('asteroid', 'debris'));
