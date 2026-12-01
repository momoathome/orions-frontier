import { sql } from 'drizzle-orm';
import { getDb } from '../../lib/db/index.js';
import { z } from 'zod';
import { defineRoute, errorResponses } from '../../lib/route.js';

const HealthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  timestamp: z.iso.datetime(),
  services: z.object({ database: z.enum(['ok', 'error']) }),
});

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      logLevel: 'silent',
      schema: {
        summary: 'Health check',
        description: 'Answers 503 when the database is unreachable.',
        response: { 200: HealthSchema, 503: HealthSchema, ...errorResponses },
      },
    },
    async (_request, reply) => {
      let database: 'ok' | 'error' = 'ok';
      try {
        await getDb().execute(sql`SELECT 1`);
      } catch {
        database = 'error';
      }
      const health = {
        status: database === 'ok' ? ('ok' as const) : ('degraded' as const),
        timestamp: new Date().toISOString(),
        services: { database },
      };
      return reply.status(database === 'ok' ? 200 : 503).send(health);
    }
  );
});
