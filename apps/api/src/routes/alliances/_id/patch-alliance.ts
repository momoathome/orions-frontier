import { AllianceProfileSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { updateAllianceProfile } from '../../../services/alliance/index.js';

const UpdateAllianceSchema = z.object({
  tag: z.string().max(16).optional(),
  name: z.string().max(64).optional(),
  description: z.string().max(4000).optional(),
});

export default defineRoute(async (app) => {
  app.patch(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Edit an alliance profile',
        description: 'Founder or officer.',
        params: idParams,
        body: UpdateAllianceSchema,
        response: { 200: AllianceProfileSchema, ...errorResponses },
      },
    },
    async (request) => updateAllianceProfile(request.user.userId, request.params.id, request.body)
  );
});
