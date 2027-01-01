import { AdminActionRequestSchema, AppError, ErrorCode } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { actOnPlayer } from '../../../../services/admin/index.js';
import { errorCode } from '../../../../lib/error-code.js';
import { sendResetMail } from '../../../../lib/reset-mail.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/actions',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: "Lock, unlock or rename a player's account, or mail a link for a new password",
        params: idParams,
        body: AdminActionRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const player = await actOnPlayer(request.user.userId, request.params.id, request.body);
      if (request.body.action === 'password_link') {
        try {
          await sendResetMail(app, player);
        } catch (error) {
          // The rest of the mail server's error can name the address.
          request.log.error(
            { code: errorCode(error) },
            'Password link of an admin could not be sent'
          );
          throw new AppError(ErrorCode.INTERNAL_ERROR, 'The mail could not be sent');
        }
      }
      return reply.status(204).send(null);
    }
  );
});
