import { ContractBoardSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { getContractBoard } from '../../../services/contracts/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get the contracts of the Orion Relay',
        description:
          'The five offers of the contract day, drawn at the first request of the day, and earlier contracts that still run or can be collected.',
        response: { 200: ContractBoardSchema, ...errorResponses },
      },
    },
    async (request) => getContractBoard(request.user.userId)
  );
});
