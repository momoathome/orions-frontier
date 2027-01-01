import { PLAYER_NOTE_MAX } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { addPlayerNote } from '../../../../services/auth/index.js';
import { defineRoute, errorResponses, idParams, writtenText } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/notes',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Write a note about a player',
        description: 'Only admins see it. It is deleted after a year or with the account.',
        params: idParams,
        body: z.object({ body: writtenText(PLAYER_NOTE_MAX) }),
        response: { 201: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await addPlayerNote(request.params.id, request.body.body);
      return reply.status(201).send(null);
    }
  );
});
