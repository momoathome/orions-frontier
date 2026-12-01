import { AlliancePostSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { deleteAlliancePost } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/posts/:postId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Delete a board post',
        description: "Your own post, or anyone's as founder or officer.",
        params: idParams.extend({ postId: z.uuid() }),
        response: { 200: z.array(AlliancePostSchema), ...errorResponses },
      },
    },
    async (request) =>
      deleteAlliancePost(request.user.userId, request.params.id, request.params.postId)
  );
});
