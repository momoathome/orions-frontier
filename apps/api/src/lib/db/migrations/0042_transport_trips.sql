-- Freighters move resources between a player's own stations, once or on a standing route.
ALTER TYPE trip_purpose ADD VALUE 'transport';
--> statement-breakpoint
ALTER TYPE trip_purpose ADD VALUE 'transport_return';
--> statement-breakpoint
CREATE TABLE transport_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_station_id uuid NOT NULL REFERENCES stations(id),
  to_station_id uuid NOT NULL REFERENCES stations(id),
  spacecraft_key varchar(64) NOT NULL,
  amount integer NOT NULL CONSTRAINT transport_routes_amount_positive CHECK (amount > 0),
  resource_key varchar(32) NOT NULL,
  keep_amount integer NOT NULL DEFAULT 0 CONSTRAINT transport_routes_keep_amount_valid
    CHECK (keep_amount >= 0),
  created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX transport_routes_from_station_id_idx ON transport_routes (from_station_id);
--> statement-breakpoint
CREATE INDEX transport_routes_to_station_id_idx ON transport_routes (to_station_id);
--> statement-breakpoint
ALTER TABLE spacecraft_trips ADD COLUMN route_id uuid REFERENCES transport_routes(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX spacecraft_trips_route_id_idx ON spacecraft_trips (route_id);
