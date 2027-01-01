-- Admins can repair flights that keep failing to settle.
ALTER TABLE admin_actions ADD COLUMN flight varchar(16);
