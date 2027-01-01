# Deployment

Runs as its own Docker project on a host it shares with other services. Only Caddy publishes ports
(80, 443); API and PostgreSQL stay on the project's internal network.

## How a merge goes live

The `CI` workflow runs on every PR and on `main`: checks, unit and integration tests, and a smoke test
of the production images. On `main` it goes on by itself:

1. **Publish:** pushes `ghcr.io/momoathome/orions-frontier-{api,web}:<commit-sha>`, once the repository
   variable `PUBLIC_DOMAIN` is set. The domain is baked into the frontend, so changing it needs a new
   build.
2. **Deploy:** only if every test passed and `DEPLOY_HOST` is set. Calls `deploy.sh` on the server, which
   checks out the commit, dumps the database, starts the images and waits until the API is healthy.
   Then the workflow checks the public address.

A failed step turns the run red and GitHub sends a mail. The server is not rolled back by itself. The API
restarts with every deploy, so players lose their connection for a moment.

## First deploy

1. Point A records for the domain and its `www` at the server and allow 22, 80 and 443 in any cloud firewall.
2. Create a key only for deploys, without a passphrase: `ssh-keygen -t ed25519 -N '' -f deploy-key`.
3. As root on the server, run [setup-server.sh](./setup-server.sh) with the domain and the content of
   `deploy-key.pub`. It installs Docker, creates the user `deploy`, clones the repository to
   `/opt/orions-frontier`, writes `.env` with fresh secrets and sets up the daily backup.
4. In `/opt/orions-frontier/.env`, set `SMTP_URL` and `MAIL_FROM`. The API does not start without them.
   Copy `WORLD_SEED` to a safe place.
5. On GitHub, create the environment `production`, limit it to `main` and store the content of
   `deploy-key` there as the secret `DEPLOY_SSH_KEY`. Then delete both key files.
6. Set these repository variables. The first five end up in the imprint and privacy pages, and the build
   stops if one is missing.

   | Variable                            | Value                                           |
   | ----------------------------------- | ----------------------------------------------- |
   | `OPERATOR_NAME`, `CONTACT_EMAIL`    | for the imprint                                 |
   | `OPERATOR_ADDRESS`                  | lines separated by `\|`                         |
   | `HOSTING_PROVIDER`, `MAIL_PROVIDER` | for the privacy page                            |
   | `DEPLOY_HOST_KEY`                   | printed by `setup-server.sh`                    |
   | `PUBLIC_DOMAIN`                     | same as `DOMAIN` in `.env`; turns publishing on |

7. Run the workflow on `main`. GitHub creates both packages as private: set them to public in their
   package settings, or log the user `deploy` in to `ghcr.io` with a token that may read packages.
8. Set `DEPLOY_HOST` to the server's address and run the workflow again. From now on every merge deploys.

To pause automatic deploys, delete `DEPLOY_HOST`.

## Rollback

Re-run the `Deploy` job of the older workflow run, or call
`/opt/orions-frontier/deploy/deploy.sh <full-commit-sha>` as `deploy`. The next merge deploys `main`
again, so revert the faulty commit there too.

If a migration ran in between, first restore the dump taken before it. Everything played since that dump
is lost. Restore into a new, empty database: `pg_restore --clean`
keeps tables the dump does not know, which then block the restore and the next migration.

```bash
docker compose -f compose.prod.yaml stop api web
docker compose -f compose.prod.yaml exec -T postgres sh -c \
  'createdb -U "$POSTGRES_USER" "${POSTGRES_DB}_restore"'
docker compose -f compose.prod.yaml exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "${POSTGRES_DB}_restore" --exit-on-error' < backups/<file>.dump
```

Only if that finished without an error, swap the databases and deploy the previous SHA:

```bash
docker compose -f compose.prod.yaml exec -T postgres sh -c \
  'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 \
    -c "ALTER DATABASE \"$POSTGRES_DB\" RENAME TO \"${POSTGRES_DB}_old\"" \
    -c "ALTER DATABASE \"${POSTGRES_DB}_restore\" RENAME TO \"$POSTGRES_DB\""'
```

The replaced database stays as `<name>_old`. Once the rollback runs, drop it with `dropdb`; the next
rollback needs the name.

## Errors

Unexpected errors of the API and of players' browsers end up in the API log, browser errors with the
commit they come from (`release`). The log rotates after 30 MB and nobody is alerted. The admin panel
counts them under **Server** for the last 24 hours; the details are only in the log:

```bash
docker compose -f compose.prod.yaml logs --no-log-prefix api | grep '"level":50'
```

## Backups

`deploy.sh` dumps before each deploy, and a cron job of the user `deploy` does so every night. Both go to
`backups/` and are kept for 14 days. `backup.sh` notes each one in the database, so the admin panel shows
the last one and warns when it is older than 26 hours.

Dumps stay on the server, so they need a copy elsewhere to survive losing it.

## Live copy for testing

To try something with real data, run a dump as a separate game on your own machine, never the other way
round. Find the newest dump, then download it into the ignored folder `backups/`:

```bash
ssh root@<server> "ls -t /opt/orions-frontier/backups | head -1"
scp root@<server>:/opt/orions-frontier/backups/<file>.dump backups/
npm run live-copy -- backups/<file>.dump
```

The game runs at http://localhost:5273 with the code of your checkout, next to the dev world and with its
own database. The command prints the admin login. Time goes on in the copy, so fetch a new dump when the
data gets old.

Before the API starts, `scripts/live-copy.sql` replaces the names of players, stations and alliances and
removes addresses, passwords, tokens, push subscriptions, messages, feedback, logbooks and the world seed.
If that fails, or a new text column is not listed there yet, the copy is deleted instead of started.

The dump itself still holds everything, so delete it afterwards. `npm run live-copy -- stop` removes the copy.

## Sharing the host

Never run `docker system prune`, restart the Docker daemon or reset ufw here: each one can take other
services on the host down with it.
