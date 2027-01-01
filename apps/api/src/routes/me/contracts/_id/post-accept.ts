import { ContractBoardSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../../middleware/auth.js';
import { acceptContract } from '../../../../services/contracts/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/accept',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Accept a contract',
        description:
          'Starts the time of an offer of today. Rejections carry `reason`: `daily_limit`, `same_target`, `already_done` or `not_open`.',
        params: idParams,

        response: { 200: ContractBoardSchema, ...errorResponses },
      },
    },
    async (request) => acceptContract(request.user.userId, request.params.id)
  );
});
