import { AppError, ErrorCode } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { insertFeedback, lockActiveUser } from './repositories/feedback.js';

/**
 * Stores a message to the operator. The lock makes a deletion of the account wait or come first, so
 * no message outlives its account.
 */
export async function sendFeedback(
  userId: string,
  message: { body: string; mayAskBack: boolean },
  now = gameNow()
): Promise<void> {
  await getDb().transaction(async (tx) => {
    if (!(await lockActiveUser(tx, userId))) {
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required');
    }
    await insertFeedback(tx, { ...message, userId, createdAt: now });
  });
}
