import { CombatReportSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../../middleware/auth.js';
import { getUserCombatReport } from '../../../services/combat/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

const ParamsSchema = z.object({ combatId: z.uuid() });

export default defineRoute(async (app) => {
  app.get(
    '/:combatId',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get a combat report',
        description: 'One combat the user flew or defended against.',
        params: ParamsSchema,
        response: { 200: CombatReportSchema, ...errorResponses },
      },
    },
    async (request) => getUserCombatReport(request.user.userId, request.params.combatId)
  );
});
