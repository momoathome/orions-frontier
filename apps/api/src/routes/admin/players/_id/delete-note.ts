import { z } from 'zod';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { removePlayerNote } from '../../../../services/auth/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/notes/:noteId',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Delete a note about a player',
        params: idParams.extend({ noteId: z.uuid() }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await removePlayerNote(request.params.id, request.params.noteId);
      return reply.status(204).send(null);
    }
  );
});
