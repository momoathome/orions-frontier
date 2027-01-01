-- For the server page of the admin panel: counted errors, and the backups `deploy/backup.sh` made.
CREATE TABLE error_counts (
  hour timestamp NOT NULL,
  source varchar(8) NOT NULL,
  message varchar(300) NOT NULL,
  count integer NOT NULL,
  last_at timestamp NOT NULL,
  PRIMARY KEY (hour, source, message)
);
--> statement-breakpoint
CREATE TABLE backups (
  finished_at timestamp PRIMARY KEY DEFAULT (now() AT TIME ZONE 'utc'),
  size_bytes bigint NOT NULL
);
