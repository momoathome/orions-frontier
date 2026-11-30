import { MyAllianceSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { acceptRequest } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/accept',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Accept an application or invitation',
        description:
          'Applications: founder or officer. Invitations: the invited player. Removes the player’s other requests.',
        params: idParams,
        response: { 200: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request) => acceptRequest(request.user.userId, request.params.id)
  );
});
