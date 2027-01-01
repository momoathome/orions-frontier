import { z } from 'zod';

/** A message of the player to the operator, with the answer to it. */
export const SentFeedbackSchema = z.object({
  id: z.string(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  answer: z.string().nullable(),
  answeredAt: z.iso.datetime().nullable(),
  isNew: z.boolean().describe('There is an answer the player has not opened yet.'),
});
export type SentFeedback = z.infer<typeof SentFeedbackSchema>;

/** `until` is the newest answer on screen, so one that arrives meanwhile stays new. */
export const AnswersSeenRequestSchema = z.object({ until: z.iso.datetime() });
