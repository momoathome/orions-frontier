import { MESSAGES } from '@orions-frontier/game-config';
import { DirectMessageSchema, SendMessageSchema } from '@orions-frontier/shared';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { sendMessage } from '../../../services/messages/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/:userId/messages',
    {
      onRequest: [authenticate],
      // After authentication, so the limit counts per player, not per IP.
      config: {
        rateLimit: {
          max: MESSAGES.PER_MINUTE,
          timeWindow: '1 minute',
          hook: 'preHandler',
          keyGenerator: (request: FastifyRequest) => request.user.userId,
        },
      },
      schema: {
        summary: 'Send a private message',
        description:
          'Rejections carry `reason`: `self`, `bot`, `blocked` (they block you) or `unblock_first` (you block them).',
        params: z.object({ userId: z.uuid() }),
        body: SendMessageSchema,
        response: { 201: DirectMessageSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await sendMessage(request.user.userId, request.params.userId, request.body))
  );
});
