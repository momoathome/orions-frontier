import { authenticate } from '../../../middleware/auth.js';
import { getSlotMap } from '../../../services/map/index.js';
import { defineRoute } from '../../../lib/route.js';

/** GET /api/world/spawn-slots: sectors and slots for the start choice and the map. */
export default defineRoute(async (app) => {
  app.get('/', { onRequest: [authenticate] }, async () => getSlotMap());
});
