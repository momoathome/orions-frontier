# Admin: notes about a player

Status (2027-01-01): implemented. Part of the [admin panel](./admin-panel-plan.md).

## Goal

The operator remembers what happened with a player, for example “warned on 3 January”, and can act fairly the next time.

## Decisions

- **On the tab “Account” of a player,** newest first, up to 1,000 characters each. A note is deleted and written anew instead of edited.
- **Only for admins.** The player is not told, and no note appears in the game or in the public API.
- **They end after twelve months,** or at once with the account. That is long enough to see that something happened again. The limit is
  one constant in `services/auth/player-notes.ts`; changing it also changes the privacy page.
- **The player has a right to read them.** The privacy page says that notes exist and what they are for, and that we tell on request what
  they say. The window reminds the operator to write facts, not opinions.
- **Not in the log of actions:** writing a note changes nothing for the player, and a deleted note must not live on there.

## Answering a request

Everything stored about the player that is not in the game itself is on the tab “Account”: copy the notes from there.

## Technology

- **Migration `0063_player_notes`.** The table belongs to `auth`, because deleting an account may not call the module `admin`.
- **Routes:** `POST /admin/players/:id/notes`, `DELETE /admin/players/:id/notes/:noteId`; the notes come with the account answer.
- Old notes are deleted by the hourly work of the API.

## Known limits

- A deleted note stays in the backups for up to 14 days, like all deleted data.

## Checks

- Integration: writing and deleting, only for existing players; the end after a year; no note outlives its account.
- Browser: both windows.
