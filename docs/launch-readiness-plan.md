# Implementation plan: Ready for launch

Status: all six slices are implemented (2026-12-25). Only the operator details and the review of the
legal texts under [Open points](#open-points) are open. Preparation for the first deploy, backlog
item 2 in the [design compass](./design-compass.md#backlog).

## Goal

Strangers can sign up without anything fundamental missing: a forgotten password does not cost the
account, the account can be deleted, the mandatory pages are there, a shared link looks good, and we
learn about errors that only occur for players.

## Starting point before the implementation

- **Account:** There is only registration, login and `GET /auth/me`. The game sends no emails.
- **Sessions:** A JWT is valid for seven days and cannot be revoked individually. A new password would
  therefore not lock out an attacker.
- **Deleting:** A user row cannot simply be removed. `stations.user_id` blocks it, and
  `combat_missions` hangs on the attacker by cascade: with them, the combat reports of their opponents
  and the data of the [Hall of Fame](./hall-of-fame-plan.md) would disappear too.
- **Legal:** No page exists. Fonts are already served from our own server, there is no tracking.
- **Appearance:** `index.html` has only a title. Unknown addresses show an empty page.
- **Errors:** The API logs unexpected errors. Nobody sees errors in the browser.

## Decisions

| Question                            | Proposal                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| How do emails get out?              | SMTP through `nodemailer`, the provider stays replaceable.                          |
| Must the email be confirmed?        | No, not for now. It is used only for resetting.                                     |
| What happens on deletion?           | Immediate and final. Stations vanish without debris, the account becomes anonymous. |
| What remains?                       | Combat reports of the opponents, with “Deleted commander” instead of the name.      |
| Language of the mandatory pages?    | German, with a short English note. The game stays English.                          |
| Where does the operator address go? | In build variables, not in the repository. It is public.                            |
| Where do browser errors go?         | To our own API and into its log. No third party.                                    |

## Slices

Each is complete on its own and can be shipped individually.

### 1. Change password and end sessions

- Migration `0043`: `users.token_version`, integer, default 0. The JWT carries the version; if it is
  missing, 0 applies so that existing logins keep working.
- `authenticate` and the check of the WebSocket connection reject an old version. Both read the user
  from the database anyway. Connections that are already open drop at the next ping, that is, after 30
  seconds at most.
- `POST /api/me/password` with the old and new password, same rate limit as the login. Raises the
  version and returns a new token: this device stays logged in, all others do not.
- New section “Account” in the settings.
- The admin account gets its password from the environment at every API start. The function is therefore
  locked for admins, with a pointer to `ADMIN_PASSWORD`.

### 2. Forgotten password

- `lib/mail.ts` with one function for sending, plus `SMTP_URL` and `MAIL_FROM` in `env.ts`,
  `.env.example` and `compose.prod.yaml`. Required in production; locally the mail ends up in the API
  log.
- `POST /api/auth/forgot-password`: always answers the same and does not wait for the sending. So
  neither text nor duration reveals whether an account exists. Bots and locked accounts get no mail. At
  most three mails per account and hour.
- The link contains a signed token with user and `token_version`, valid for 30 minutes. The reset raises
  the version with a condition on the old one, so every link works exactly once, without a table of its
  own.
- This token gets its own key derived from `JWT_SECRET`. Otherwise it could be used as a login token.
- It stands behind `#` in the address so that it appears in no server log.
- Pages `/forgot-password` and `/reset-password` based on `AuthShell`.
- `known-limit`: Whoever mistyped their email cannot reset anything. For now it can only be changed
  through the contact in the imprint.

### 3. Delete account

- `POST /api/me/delete-account` with password, in one transaction. Accessible in the “Account” section;
  the dialog names what is lost and requires the password.
- **Alliance:** The member leaves, their own posts and requests are removed. A founder hands over to the
  longest-serving officer, otherwise to the longest-serving member; a last member dissolves the alliance.
- **Stations:** `destroyStation` for each, without a debris field. Foreign fleets stationed there for
  defense are sent home by the existing tick in `combat/support.ts` on its own.
- **Trips:** Attacks and transports in flight run out through the existing paths. Settlers in flight are
  deleted, otherwise they would found a station for the deleted account.
- **Data:** Messages, blocks, logbook, research, missions and queues are deleted. The name becomes
  “Deleted commander” with a short code, the email `<id>@deleted.invalid`, the password hash unusable,
  the status `inactive`. Do not use `@system.invalid`, which marks bots; block `@deleted.invalid` at
  registration.
- **Names in other players' logbooks** are stored there as finished text and stay. The privacy policy
  says so and offers removal on request.
- The flow needs alliance, messages and combat. It goes into a new folder `account` on layer 6, entered
  in `LAYERS` and `services/README.md`.
- Admin and bot accounts cannot be deleted this way.
- `known-limit`: Whoever is being attacked can take the loot away from the opponent by deleting. A
  waiting period comes only when somebody exploits this.

### 4. Imprint and privacy

- Pages `/imprint` and `/privacy`, public, also reachable while logged in. Linked on the landing page,
  below login and registration and in the account menu. The registration shows a note about the privacy
  policy.
- Name, address, contact email, hoster and email provider come as build variables by the same path as
  `PUBLIC_DOMAIN`. If one is missing, the production build aborts.
- The privacy policy names what the game really does:
  - account (name, email, password hash), game data, messages, last visit;
  - server logs with IP address and the error reports from slice 6;
  - login token and settings in `localStorage`, only what is technically necessary. As far as I know, a
    cookie banner is therefore not required;
  - hoster and email provider as processors;
  - retention: backups 14 days. A deleted account remains in the backups for that long;
  - rights of the players and the contact address, also for access requests and reports of content.
- **Logs:** Today only their size limits their duration (3 × 10 MB). For a clear statement the logger
  shortens the IP address.
- I can draft the texts but cannot give legal advice. Before the launch, someone with expertise should
  review them, also because of messages and the alliance board (reporting channel for content).

### 5. Appearance

- **Icons:** `favicon.svg` from the wordmark, plus an Apple touch icon with 180 px.
- **Sharing:** Description, Open Graph and Twitter details and a preview image with 1,200 × 630 px, cut
  from the existing Mole motif. The image address needs the full domain from the build.
- **Title per page** through the routes, e.g. “Log in · Orion's Frontier”.
- **Tab title in the game:** During an attack “⚠ 04:12 Incoming attack”, otherwise the normal title.
  `attentionItems` already provides the data. Other hints stay out, otherwise the tab blinks constantly.
- **404 page** instead of an empty page, with a way back into the game.
- `robots.txt`: today Caddy would serve the app for it.

### 6. Error collection

- **Browser:** A small module catches Vue errors, `error` and `unhandledrejection` and sends message,
  stack, route, version and browser to `POST /api/client-errors`. The same error only once per session,
  at most ten. No inputs, no tokens, no user ID; addresses without query and hash.
- **API:** The endpoint is open because the landing page can have errors too. Hence strict lengths in the
  schema and a rate limit per IP. It writes one log line with `clientError: true`.
- **Viewing:** A command in `deploy/README.md` filters client and server errors from the log.
- **Version:** The commit SHA goes into the build and the log, otherwise a stack cannot be attributed.
- **After a deploy** an open tab lacks the old files, e.g. those of the map. On `vite:preloadError` the
  page reloads once.
- `known-limit`: Nobody is notified actively, and the log rotates after 30 MB. A table of its own or
  GlitchTip is worthwhile only when this is no longer enough.

## Order

1 → 2 → 3, because 2 and 3 use the token version. 5 and 6 depend on nothing. 4 comes last because the
privacy policy describes what 2, 3 and 6 actually do.

## Tests

- Integration: old token invalid after a password change, also on the WebSocket; reset link usable only
  once, also with two simultaneous requests, and not as a login token; same answer for known and unknown
  email.
- Integration for deleting: the opponent's reports remain, name and email are gone, the founder is
  replaced, an allied fleet comes home, an attack in flight is settled cleanly, deleting twice does no
  harm.
- Unit: tab title, limiting and cleaning of the error reports.
- Deleting intervenes in the game mechanics: `npm run verify` for that, otherwise `npm run check`.

## Open points

Only the operator can take care of them. `deploy/README.md` says where the values belong.

1. **Email provider** and sender address, including SPF and DKIM records for the domain. Real sending is
   not tested yet.
2. **Details for imprint and privacy.** The address: private or through a service with an address that is
   valid for legal service.
3. **Have the legal texts reviewed**, also the names in other players' logbooks and the reporting channel
   for content.

## Not included

Confirming or changing the email, two-factor, login through third parties, terms of use, push messages,
statistics about players and installation as an app.
