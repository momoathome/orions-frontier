-- The operator answers feedback in the game instead of by mail.
ALTER TABLE feedback
  ADD COLUMN answer varchar(2000),
  ADD COLUMN answered_at timestamp,
  ADD COLUMN answer_seen_at timestamp;
