import { CombatReportSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';
import { recallAttack } from '../../../../services/combat/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/recall',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Recall an attack',
        description:
          'Attacker only, until the fleet arrives. It flies home for as long as it was out; warp fuel is not refunded and a protection the attack ended stays ended.',
        params: idParams,
        response: { 200: CombatReportSchema, ...errorResponses },
      },
    },
    async (request) => recallAttack(request.user.userId, request.params.id)
  );
});
