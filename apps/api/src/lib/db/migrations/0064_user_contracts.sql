-- Daily contracts of the Orion Relay (docs/daily-contracts.md): offers, progress and rewards.
CREATE TABLE user_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  contract_day date NOT NULL,
  position integer NOT NULL,
  target jsonb NOT NULL,
  reward jsonb NOT NULL,
  effort real NOT NULL,
  value integer NOT NULL,
  hours integer NOT NULL,
  needed bigint NOT NULL,
  progress bigint NOT NULL DEFAULT 0,
  accepted_at timestamp,
  ends_at timestamp,
  completed_at timestamp,
  returned_at timestamp,
  collected_at timestamp,
  CONSTRAINT user_contracts_day_position_unique UNIQUE (user_id, contract_day, position)
);
--> statement-breakpoint
CREATE INDEX user_contracts_running_idx ON user_contracts (user_id, ends_at)
  WHERE accepted_at IS NOT NULL AND completed_at IS NULL AND returned_at IS NULL;
