# Feedback: answers in the game

Status (2027-01-01): implemented. Part of the [admin panel](./admin-panel-plan.md).

## Goal

The operator answers a message in the panel, and the player reads the answer in the game. No mail is needed, so it also works for
players who did not allow questions by email.

## Decisions

- **One answer per message.** It is no chat: whoever wants to go on writes a new message. Another answer replaces the one before and is
  new to the player again.
- **Answering marks the message done.** It can be reopened as before.
- **The hint is quiet:** a dot at the account button and a number at “Feedback” in its menu, no banner and no push notification. The
  feedback window then opens with the messages of the player.
- **The panel shows whether the answer was read.** The privacy page says so.
- **Answers are not in the log of actions,** because the message itself keeps text and time.
- **Deletion:** message and answer end with the account.

## Technology

- **Migration `0061_feedback_answers`:** `answer`, `answered_at` and `answer_seen_at` in `feedback`.
- **Routes:** `PUT /admin/feedback/:id/answer`, `GET /me/feedback`, `POST /me/feedback/seen`. API tokens are refused, as for sending.
- **Realtime:** `feedback_answered` to the author.

## Known limits

- The window shows the last 20 messages, those with the newest answer first.
- Somebody who no longer plays does not see the answer. With the permission to ask back a mail still works.

## Checks

- Integration: only the author reads the answer; it stays new until it is opened; another one is new again.
- Browser: answering in the panel, the hint and the window in the game.
