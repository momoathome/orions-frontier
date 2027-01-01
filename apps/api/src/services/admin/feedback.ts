import {
  AppError,
  ErrorCode,
  type AdminFeedbackPage,
  type FeedbackState,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { countFeedback, listFeedback, updateFeedbackDone } from '../feedback/index.js';
import { hasPage } from './player-page.js';

export async function getFeedback(query: {
  state?: FeedbackState | undefined;
  playerId?: string | undefined;
  limit: number;
  offset: number;
}): Promise<AdminFeedbackPage> {
  const db = getDb();
  const [total, rows] = await Promise.all([countFeedback(db, query), listFeedback(db, query)]);
  return {
    total,
    entries: rows.map(({ author, createdAt, doneAt, answeredAt, answerSeenAt, ...entry }) => ({
      ...entry,
      author: { id: author.id, name: author.name, hasPage: hasPage(author) },
      createdAt: createdAt.toISOString(),
      doneAt: doneAt?.toISOString() ?? null,
      answeredAt: answeredAt?.toISOString() ?? null,
      answerSeen: answerSeenAt !== null,
    })),
  };
}

/** Repeating it changes nothing. */
export async function setFeedbackDone(id: string, done: boolean, now = gameNow()): Promise<void> {
  if (!(await updateFeedbackDone(getDb(), id, done ? now : null))) {
    throw new AppError(ErrorCode.NOT_FOUND, 'No such feedback');
  }
}
