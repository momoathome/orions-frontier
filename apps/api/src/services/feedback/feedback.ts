import { AppError, ErrorCode, type SentFeedback } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import {
  insertFeedback,
  listFeedbackOfUser,
  lockActiveUser,
  updateAnswersSeen,
  updateFeedbackAnswer,
} from './repositories/feedback.js';

// known-limit: older messages stay stored but leave the window; page the list if players miss them.
const SHOWN_MESSAGES = 20;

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

/** What the player wrote to the operator, with the answers. */
export async function getSentFeedback(userId: string): Promise<SentFeedback[]> {
  const rows = await listFeedbackOfUser(getDb(), userId, SHOWN_MESSAGES);
  return rows.map(({ id, body, createdAt, answer, answeredAt, answerSeenAt }) => ({
    id,
    body,
    createdAt: createdAt.toISOString(),
    answer,
    answeredAt: answeredAt?.toISOString() ?? null,
    isNew: answeredAt !== null && answerSeenAt === null,
  }));
}

/** Another answer replaces the one before, and the player sees it as new. */
export async function answerFeedback(id: string, answer: string, now = gameNow()): Promise<void> {
  const author = await updateFeedbackAnswer(getDb(), id, answer, now);
  if (!author) throw new AppError(ErrorCode.NOT_FOUND, 'No such feedback');
  publishUserEvent(author, 'feedback_answered', {});
}

export const markAnswersSeen = (userId: string, until: Date, now = gameNow()): Promise<void> =>
  updateAnswersSeen(getDb(), userId, until, now);
