-- Read-only access for a player's tools; only the hash of a token is kept.
CREATE TABLE api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name varchar(50) NOT NULL,
  token_hash varchar(64) NOT NULL CONSTRAINT api_tokens_token_hash_unique UNIQUE,
  token_version integer NOT NULL,
  created_at timestamp NOT NULL,
  expires_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX api_tokens_user_idx ON api_tokens (user_id);
