import { FEEDBACK } from '@orions-frontier/game-config';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { sendFeedback } from '../../../services/feedback/index.js';

const BodySchema = z.object({
  body: z
    .string()
    .trim()
    .min(1)
    .max(FEEDBACK.BODY_MAX)
    // PostgreSQL cannot store it.
    .refine((text) => !text.includes('\0'), 'Must not contain a null character'),
  mayAskBack: z.boolean().describe('The operator may ask back by email.'),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      // After authentication, so the limit counts per player, not per IP.
      config: {
        rateLimit: {
          max: FEEDBACK.PER_HOUR,
          timeWindow: '1 hour',
          hook: 'preHandler',
          keyGenerator: (request: FastifyRequest) => request.user.userId,
        },
      },
      schema: {
        summary: 'Send feedback',
        description: 'A message to the operator of the game, who sees it with the player name.',
        body: BodySchema,
        response: { 201: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await sendFeedback(request.user.userId, request.body);
      return reply.status(201).send(null);
    }
  );
});
