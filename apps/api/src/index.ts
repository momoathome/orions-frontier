import { buildApp } from './app.js';
import { logger } from './lib/logger.js';
import { initDb } from './lib/db/index.js';
import { runExclusiveWorldTick, startSimulationScheduler } from './services/simulation/index.js';
import { seedAdminUser, seedAsteroidWorld } from './seed.js';
import { assertKnownSpacecraftKeys } from './services/station/index.js';
import { pruneErrorCounts, recordDailyStats, startErrorCounting } from './services/admin/index.js';
import { pruneActivity, prunePlayerNotes } from './services/auth/index.js';
import { runMigrations } from './lib/db/migrate.js';
import { parseEnv } from './lib/env.js';

const HOURLY_WORK_MS = 60 * 60 * 1_000;

const pruneOldData = async () => {
  try {
    await pruneActivity();
    await pruneErrorCounts();
    await prunePlayerNotes();
  } catch (error) {
    logger.error({ err: error }, 'Pruning old data failed');
  }
};

const writeDailyStats = async () => {
  try {
    await recordDailyStats();
  } catch (error) {
    logger.error({ err: error }, 'Writing the daily stats failed');
  }
};

const runHourlyWork = async () => {
  await pruneOldData();
  await writeDailyStats();
};

export const start = async () => {
  try {
    process.loadEnvFile();
  } catch {
    // Docker and production environments inject variables directly.
  }

  try {
    const env = parseEnv();
    process.env['NODE_ENV'] = env.NODE_ENV;

    // Initialize database
    await initDb();
    logger.info('Database connected');

    // Run migrations before any seeding or queries
    await runMigrations();
    logger.info('Migrations applied');
    const stopErrorCounting = startErrorCounting();

    // Ships of a removed type would make their arrivals fail forever; stop before the scheduler.
    await assertKnownSpacecraftKeys();

    await seedAsteroidWorld();
    logger.info('Asteroid world seeded');

    if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
      await seedAdminUser(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
      logger.info('Admin user seeded');
    }

    const fastify = await buildApp();

    // Complete overdue work before accepting traffic, then poll PostgreSQL.
    await runExclusiveWorldTick();
    const simulationScheduler = startSimulationScheduler();
    await runHourlyWork();
    const hourlyTimer = setInterval(() => void runHourlyWork(), HOURLY_WORK_MS);
    fastify.addHook('onClose', async () => {
      clearInterval(simulationScheduler);
      clearInterval(hourlyTimer);
      await stopErrorCounting();
    });

    // Start server
    await fastify.listen({ port: env.API_PORT, host: env.API_HOST });
    fastify.log.info(`🚀 API server is running on http://${env.API_HOST}:${env.API_PORT}`);
  } catch (err) {
    logger.error(err);
    process.exit(1);
  }
};

if (import.meta.main) void start();
