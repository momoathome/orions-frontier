-- Each drone launch doubles the price of the next one; older launches stay null and do not count.
ALTER TABLE world_missions ADD COLUMN drone_price_base_at timestamp;
--> statement-breakpoint
-- "Into the Dark" asks for 15, 40 and 100 expeditions instead of 20, 60 and 200: players already
-- past a new target would never cross it again.
INSERT INTO user_achievements (user_id, achievement_key, tier, unlocked_at)
SELECT c.user_id, 'into_the_dark', t.tier, now()
FROM user_counters c
JOIN (VALUES (3, 15), (4, 40), (5, 100)) AS t (tier, target) ON c.value >= t.target
WHERE c.key = 'expeditions'
ON CONFLICT DO NOTHING;
