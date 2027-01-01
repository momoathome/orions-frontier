-- Admins can rename alliances and add or remove members. A rename concerns no single account, and the
-- label keeps the log readable once the alliance has ended.
ALTER TABLE admin_actions
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN alliance_id uuid REFERENCES alliances(id) ON DELETE SET NULL,
  ADD COLUMN alliance varchar(40);
