# Implementation plan: private messages

Status: implemented on 2026-12-03, for the decisions see [Decisions](#decisions). Was backlog item 4 in the
[design compass](./design-compass.md#backlog). Way of working, test commands and commit rules as in the
[sector plan](./sector-expansion-plan.md#way-of-working-red--green--refactor).

## Goal

Two players write to each other directly: make arrangements, threaten, negotiate, complain after an attack. Whoever is harassed blocks the other and hears
nothing more from them. No more than that: no groups, no attachments, no real-time chat look. The alliance already has its board.

## Invariants

- **Only one's own conversations:** Every query filters on the server by `sender = me or recipient = me`. A conversation route takes only the counterpart as
  a parameter, so a conversation between others cannot even be addressed.
- **Blocking works immediately and completely:** As long as A blocks the player B, A sees no message from B (not even old ones), does not see B in the
  conversation list and has no unread counter for it. B cannot write to A. The read filter makes a race between sending and blocking harmless.
- **Text only:** The content is rendered as text (Vue interpolation), never as HTML or Markdown.
- **No gameplay advantage:** Messages move no resources and create no logbook entries.

## Data model

New module `messages` on layer 2 next to `alliance`; it needs only `auth` (names, status) and `lib` (realtime). Entry in `LAYERS` in
`.dependency-cruiser.cjs` and in the tables in `apps/api/src/services/README.md`.

- `direct_messages`: `id`, `sender_id`, `recipient_id` (both `users`, `on delete cascade`), `body` (`varchar(2000)`), `created_at`, `read_at` (null =
  unread). Indexes: `(recipient_id, read_at)` for the counter,
  `(least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at)` for conversation and list.
- `user_blocks`: `blocker_id`, `blocked_id`, `created_at`, primary key of both.

A conversation is the pair of two players, not a row of its own. The list is `DISTINCT ON (least, greatest)` over the newest message per pair. Values in
`packages/game-config/src/messages.ts` (`MESSAGES.BODY_MAX`, `MESSAGES.KEPT_PER_PAIR`, `MESSAGES.PAGE`), types in `packages/shared/src/messages.ts`.
Migration and schema export belong in slice 1.

## Slice 1: writing and reading

Goal: A player writes to another, who sees it in the list with an unread counter and reads the conversation.

- Routes:
  - `GET /me/conversations`: per counterpart name, preview (120 characters), time, number of unread; plus the total number of unread messages for the badge.
  - `GET /me/conversations/:userId?before=<iso>`: messages of the pair, newest first, `MESSAGES.PAGE` per page.
  - `POST /me/conversations/:userId/messages` (`{ body }`): creates a message and returns it.
  - `POST /me/conversations/:userId/read`: sets `read_at` for all unread messages from the counterpart to me. A call of its own, because a GET should change
    nothing.
- Rules in the service: text trimmed, 1 to `BODY_MAX` characters; not to oneself; the recipient must exist and be active, otherwise `NOT_FOUND`; for bots see
  decision A.
- Sending in one transaction: insert the message, then delete older messages of the pair beyond `KEPT_PER_PAIR` (like `prunePosts` of the board).
- Realtime: new event `message_received` (`{ messageId, fromUserId, fromUsername }`) to the recipient, after the commit.
- Spam protection: `config.rateLimit` on the send route with a `keyGenerator` by user ID, starting value 20 messages per minute.
- Red (integration):
  - A writes to B: B sees the conversation with 1 unread, 0 after `read`; A sees 0.
  - C reads `/me/conversations/A` and gets an empty conversation, never the messages between A and B.
  - To oneself, to an unknown ID or to a locked player: rejected.
  - After `KEPT_PER_PAIR + 1` messages `KEPT_PER_PAIR` remain; the oldest is missing.

## Slice 2: blocking

Goal: Whoever is harassed ends it with one click.

- Routes: `GET /me/blocks` (ID, name, since), `PUT /me/blocks/:userId`, `DELETE /me/blocks/:userId`. Both idempotent.
- Sending checks in the same transaction whether the recipient has blocked the sender. For the error see decision B.
- List, conversation, counter and realtime event leave out messages of blocked players. Unblocking shows the old messages again; there are no new ones from the
  time of the block.
- May whoever blocks keep writing to the blocked player? See decision C.
- Red (integration): A blocks B. B cannot write to A, A no longer sees B in the list and has no unread remainder. After unblocking the old conversation is there
  again.

## Slice 3: interface

Goal: Messages can be reached from everywhere a player name is seen.

- New feature `apps/frontend/src/features/messages/` with a store (list, counter, open conversation) and `MessagesTab.vue`: conversations on the left, the open
  conversation with an input field and character counter on the right; one after the other on the phone. Opens as a `UiModal` through `accountModal` in
  `MapView.vue`, like logbook and alliance.
- Badge with the unread total in the `TopHud` next to the logbook. The store loads the list at the start and counts up on `message_received`; if the conversation is
  open, it reloads it and reports it as read.
- Entries with **Message** in exactly three places: `TargetStationPanel.vue`, the member list of the alliance and the ranking. Not for the own station and not for
  bots.
- **Block** and **Unblock** in the header of the conversation; the list of blocked players in the settings next to `OnboardingSetting`.
- Empty and error states: no conversation, recipient blocked, rate limit (“Too many messages, try again in a minute”).
- Test (Vitest): The store counts up on `message_received` and resets to 0 when the conversation is opened.

## Slice 4: completion

- `npm run verify`, plus a visual check in the browser with two accounts: writing, badge in real time, blocking.
- Remove backlog item 4 from the design compass, status of this plan to “implemented”.

## Decisions

Confirmed on 2026-12-03.

- **A. Bots:** Messages to bots are locked, the button is missing for bots. Reason: bots are already marked as bots on the map and never answer; a message into the
  void feels like an error.
- **B. Blocked, what does the sender see?** A clear message “This player does not accept your messages” instead of silently swallowing it. Reason: silent swallowing
  leaves the sender guessing and writing on; saying it openly is more honest and ends it faster.
- **C. Writing to somebody you block yourself:** locked with the hint “Unblock to reply”. Otherwise one could provoke without having to see the answer.
- **D. Retention:** the newest 500 messages per pair, no deleting of individual messages or whole conversations in the first cut.
- **E. Limiting new conversations:** no limit of its own, only the rate limit per minute. A daily limit for new counterparts only when mass messaging becomes
  noticeable.

## Not in this plan

- Group and alliance chats (the alliance has the board), attachments, editing, search.
- Reporting and moderation by admins: comes with the admin panel (backlog 1) if necessary.
- Read receipts for the sender and typing indicator.
- Clickable player names everywhere (address book idea in the backlog under “Later”).
