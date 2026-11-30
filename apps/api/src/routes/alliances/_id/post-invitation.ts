import { MyAllianceSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { invitePlayer } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/invitations',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Invite a player',
        description: 'Founder or officer; open for 7 days until the player accepts or declines.',
        params: idParams,
        body: z.object({
          username: z.string().min(1).max(50),
          message: z.string().max(1000).default(''),
        }),
        response: { 201: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await invitePlayer(
            request.user.userId,
            request.params.id,
            request.body.username,
            request.body.message
          )
        )
  );
});
