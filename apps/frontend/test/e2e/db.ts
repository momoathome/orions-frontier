import { existsSync } from 'node:fs';
import postgres from 'postgres';

// The dev stack's credentials live in the repo's .env (compose.yaml reads the same file).
const envFile = new URL('../../../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** Direct access to the dev database, for seeding what the UI cannot create quickly. */
export function devDb() {
  const env = process.env;
  const url =
    env['E2E_DATABASE_URL'] ??
    `postgresql://${env['POSTGRES_USER'] ?? 'orionsfrontier'}:${env['POSTGRES_PASSWORD'] ?? ''}@127.0.0.1:${env['POSTGRES_PORT'] ?? '5432'}/${env['POSTGRES_DB'] ?? 'orionsfrontier'}`;
  return postgres(url, { max: 1 });
}
