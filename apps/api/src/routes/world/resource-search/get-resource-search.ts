import { ResourceKeySchema, ResourceSearchResponseSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../../middleware/auth.js';
import { searchVisibleResource } from '../../../services/world/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

const QuerySchema = z.object({
  resource: z.union([ResourceKeySchema, z.literal('wreck')]),
  x: z.coerce.number(),
  y: z.coerce.number(),
});

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Search a resource or wrecks in scanner coverage',
        description:
          'Asteroids, wrecks and debris inside scanner coverage that still hold the resource, nearest to x/y first; `resource=wreck` lists every wreck and debris field with anything left. Veins the viewer has not researched stay hidden, as on the map.',
        querystring: QuerySchema,
        response: { 200: ResourceSearchResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { resource, x, y } = request.query;
      return searchVisibleResource(request.user.userId, resource, { x, y });
    }
  );
});
