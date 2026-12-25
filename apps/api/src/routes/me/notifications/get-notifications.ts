import { PushConfigSchema } from '@orions-frontier/shared';
import { pushPublicKey } from '../../../lib/push.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { authenticate } from '../../../middleware/auth.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'The key a browser subscribes to notifications with',
        response: { 200: PushConfigSchema, ...errorResponses },
      },
    },
    async () => ({ publicKey: pushPublicKey() })
  );
});
