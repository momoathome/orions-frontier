import { MyAllianceSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { deleteAllianceRequest } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Decline or withdraw a request',
        description: 'The player concerned, or a founder or officer of the alliance.',
        params: idParams,
        response: { 200: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request) => deleteAllianceRequest(request.user.userId, request.params.id)
  );
});
