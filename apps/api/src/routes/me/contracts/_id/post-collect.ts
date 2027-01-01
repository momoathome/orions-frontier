import { CollectContractSchema, ContractBoardSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../../middleware/auth.js';
import { collectContract } from '../../../../services/contracts/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/collect',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Collect the reward of a contract',
        description:
          'Books the whole reward to one own station. Rejections carry `reason`: `not_fulfilled`, `already_collected`, `too_late`, `storage_full` or `hangar_full`.',
        params: idParams,
        body: CollectContractSchema,
        response: { 200: ContractBoardSchema, ...errorResponses },
      },
    },
    async (request) =>
      collectContract(request.user.userId, request.params.id, request.body.stationId)
  );
});
