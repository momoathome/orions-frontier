# Implementation plan: manage alliances in the admin panel

Status (2027-01-01): implemented. Extends the [admin panel](./admin-panel-plan.md#actions); the alliance rules are in the
[alliance plan](./alliance-plan.md).

## Goal

The operator can change name, description, members and founder of an alliance and disband it, without SQL on the server. Typical
cases: a text that is not acceptable, or a dispute the alliance cannot solve itself.

## Rules

- Like the [station actions](./admin-station-actions-plan.md): an entry in `admin_actions` in the same transaction, no reason, no
  password again. They work on the operator's own alliance and account too.
- **The players concerned are told** in the logbook, as an action of the operator: every member after a rename, the player after being
  added or removed, the old and the new founder, and every member after a new description or at the end of the alliance. Other members are not told about somebody added or removed, as with every other joining.
- Their open tabs load the alliance again through a new event `alliance_changed`.

| Action     | Rule                                                                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rename** | Tag and name together, same rules as at the founding, both unique regardless of case                                                               |
| **Add**    | By player name, as a member. The 24 hours of waiting after leaving and the limit of 20 members do not bind the operator. Open requests are deleted |
| **Remove** | Like a removal by the founder, so the 24 hours of waiting start. The operator can add the player elsewhere at once                                 |

- **Description:** same limit as for the players; an empty text removes it. The log says that it changed, but keeps no old text.
- **Founder:** any member can be appointed. The founder until now stays as an officer, as after handing the role over.
- **Disband:** the alliance ends for all members at once, with its board, requests and relations. Like a disbanding by the founder it
  starts no waiting time. Afterwards only the log still names the alliance.
- **Founder removed:** the role goes to the longest-serving officer, else the longest-serving member, as when a founder deletes the
  account. The window names the successor before the click.
- **Last member removed:** the alliance ends, with its board and its relations. The window says so.
- **Refused:** a player who is in an alliance already (remove them there first), bots, deleted accounts.

## Technology

- **Routes,** behind `authenticateAdmin`: `GET /admin/alliances/:id` (profile, members, log) and `POST /admin/alliances/:id/actions`
  with `rename_alliance` (`tag`, `name`), `set_description` (`description`), `add_member` (`username`), `remove_member` or
  `set_founder` (`userId`), or `disband_alliance`. The list uses the public
  `GET /alliances`.
- **Migration 0058:** `admin_actions` gets `alliance_id` (empty once the alliance has ended) and `alliance` (tag and name at that time,
  so the log stays readable). `user_id` becomes nullable, because a rename concerns no single player.
- **Service:** `services/alliance/operator.ts` changes the alliance inside a given transaction and shares joining, leaving and
  succession with the actions of players. `services/admin/alliance-actions.ts` opens the transaction, writes the log and sends the
  event. Lock order as everywhere: alliance, then user.

## Interface

- New area **Alliances** in the side bar: a list with tag, name and number of members. Each opens a page with its members, their
  rank, the actions and the log.
- The Account tab of a player links to the alliance. Its log shows when the player was added or removed.

## Checks

- Integration: rename (taken, invalid, same name), add (waiting time and limit ignored; member, bot, deleted and unknown account
  refused), remove (member, founder with succession, last member), logbook and log of each, nothing changes without the log entry,
  the same player added to two alliances at the same moment ends up in one.
- The existing test that walks over all routes under `/admin` covers the access.

## Not included

- Appointing officers: that is for the founder, whom the operator can appoint.
- The board and circulars stay unreadable for the operator, like private messages.
