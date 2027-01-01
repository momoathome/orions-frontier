import { ContractBoardSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../../middleware/auth.js';
import { returnContract } from '../../../../services/contracts/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/return',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Return a running contract',
        description:
          'Ends it without a reward; its place for the day stays used. Rejected with `not_running`.',
        params: idParams,

        response: { 200: ContractBoardSchema, ...errorResponses },
      },
    },
    async (request) => returnContract(request.user.userId, request.params.id)
  );
});
