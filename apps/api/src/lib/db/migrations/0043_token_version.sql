-- Login tokens carry this number; a new password raises it and ends every other session.
ALTER TABLE users ADD COLUMN token_version integer NOT NULL DEFAULT 0;
