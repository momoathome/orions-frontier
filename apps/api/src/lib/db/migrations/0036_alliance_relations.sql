-- Diplomacy: one relation per alliance pair, stored with the smaller id first.
CREATE TABLE alliance_relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alliance_a uuid NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  alliance_b uuid NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  kind varchar(8) NOT NULL CONSTRAINT alliance_relations_kind_valid
    CHECK (kind IN ('ally', 'nap', 'war')),
  status varchar(8) NOT NULL CONSTRAINT alliance_relations_status_valid
    CHECK (status IN ('proposed', 'active')),
  proposed_by uuid NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  created_at timestamp NOT NULL,
  CONSTRAINT alliance_relations_ordered CHECK (alliance_a < alliance_b)
);
--> statement-breakpoint
CREATE UNIQUE INDEX alliance_relations_pair_unique ON alliance_relations (alliance_a, alliance_b);
--> statement-breakpoint
CREATE INDEX alliance_relations_b_idx ON alliance_relations (alliance_b);
