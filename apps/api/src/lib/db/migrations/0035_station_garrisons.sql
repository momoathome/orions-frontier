-- Support at allied stations: the fleet stays locked at its home station while it flies or defends.
ALTER TYPE trip_purpose ADD VALUE 'support';
--> statement-breakpoint
ALTER TYPE trip_purpose ADD VALUE 'support_return';
--> statement-breakpoint
CREATE TABLE station_garrisons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  home_station_id uuid NOT NULL REFERENCES stations(id),
  host_station_id uuid NOT NULL REFERENCES stations(id),
  fleet jsonb NOT NULL,
  status varchar(16) NOT NULL CONSTRAINT station_garrisons_status_valid
    CHECK (status IN ('outbound', 'stationed', 'returning')),
  trip_id uuid REFERENCES spacecraft_trips(id),
  created_at timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX station_garrisons_host_idx ON station_garrisons (host_station_id);
--> statement-breakpoint
CREATE INDEX station_garrisons_owner_idx ON station_garrisons (owner_user_id);
--> statement-breakpoint
CREATE INDEX station_garrisons_home_idx ON station_garrisons (home_station_id);
--> statement-breakpoint
CREATE UNIQUE INDEX station_garrisons_trip_unique ON station_garrisons (trip_id);
