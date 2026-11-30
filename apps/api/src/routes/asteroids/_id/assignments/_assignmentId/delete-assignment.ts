import { AppError, ErrorCode } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../../middleware/auth.js';
import { requestAsteroidAssignmentRecall } from '../../../../../services/mining/index.js';
import { publishUserEvent } from '../../../../../lib/realtime.js';
import { defineRoute, shipAmountQuery, errorResponses } from '../../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Recall miners from an asteroid',
        description: 'Recalls `amount` miners; the recall is processed in the background.',
        params: z.object({ id: z.uuid(), assignmentId: z.uuid() }),
        querystring: z.object({ amount: shipAmountQuery.default(1) }),
        response: { 202: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { id, assignmentId } = request.params;
      if (
        !(await requestAsteroidAssignmentRecall({
          assignmentId,
          asteroidId: id,
          userId: request.user.userId,
          amount: request.query.amount,
        }))
      ) {
        throw new AppError(
          ErrorCode.NOT_FOUND,
          'Assignment not found or not enough active miners remain'
        );
      }

      publishUserEvent(request.user.userId, 'mining_tick_completed', {});

      return reply.status(202).send(null);
    }
  );
});
