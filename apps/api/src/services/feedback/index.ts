export { answerFeedback, getSentFeedback, markAnswersSeen, sendFeedback } from './feedback.js';

// Reads and writes other modules may use; the tables stay owned by this module.
export {
  countFeedback,
  deleteFeedbackOfUser,
  listFeedback,
  updateFeedbackDone,
} from './repositories/feedback.js';
