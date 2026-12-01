-- Alliance radar: a coverage change bumps the version from a sequence, so a rolled-back bump is never reused.
CREATE SEQUENCE alliance_coverage_version_seq;
--> statement-breakpoint
ALTER TABLE alliances ADD COLUMN coverage_version bigint NOT NULL DEFAULT 0;
