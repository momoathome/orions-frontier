import { GameDataSchema } from '@orions-frontier/shared';
import { gameData } from '../../lib/game-data.js';
import { defineRoute, errorResponses } from '../../lib/route.js';

export default defineRoute(async (app) => {
  // Only a release changes it.
  const data = gameData();
  app.get(
    '/',
    {
      schema: {
        summary: 'Get the game data',
        description:
          'Every building, defense, research and ship with costs, times, effects and requirements per level, plus the constants of the formulas. No login; web pages on any domain may load it. Cached for an hour.',
        response: { 200: GameDataSchema, ...errorResponses },
      },
      // Public numbers only, so wikis and calculators may load them; every other route stays closed.
      config: { cors: { origin: '*' }, rateLimit: { max: 60 } },
    },
    async (_request, reply) => reply.header('cache-control', 'public, max-age=3600').send(data)
  );
});
