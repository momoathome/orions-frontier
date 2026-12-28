# Notifications outside the tab

Status: Implemented for browsers on the PC (2026-12-25), all three slices. Checked with real push in Chrome and Edge on
Windows: game in the foreground, background tab, tab after a reload without a click and no game tab. Open: Firefox, Chrome and
Edge after quitting the browser, and how the sounds sound.

## Goal

Whoever does not have the game in front of them still learns of attacks, finished research and full storage. The sound tells what
it is about without looking.

## What the browser allows

- **Web Push** wakes a small script of the game (service worker), even without an open tab. The browser itself must be running.
- **No browser can play custom sounds in a notification.** It uses the system sound or stays silent (`silent`). Only an open page of
  the game can play custom sounds, also in the background.
- **Sound only after an input:** After loading, the page usually needs a click or key press before it may play sound.
- **Sleeping tabs:** Chrome can freeze or discard background tabs. The service worker is not affected, so the notification must never
  depend on the tab.

It follows what the player gets:

| State on the PC                          | Notification                        | Sound        |
| ---------------------------------------- | ----------------------------------- | ------------ |
| Game in the foreground                   | none, the game shows it             | custom sound |
| Game open, another tab or another window | yes                                 | custom sound |
| Game open, tab asleep or sound blocked   | yes                                 | system sound |
| No tab, browser running                  | yes                                 | system sound |
| Browser quit completely                  | at the next start, if still current | system sound |

The last row cannot be improved with a website. Chrome and Edge can keep running in the background after the window is closed if the
player allows it in the browser settings.

## A single path

The server always sends every notification as a push, whether or not the game is open. The service worker then decides:

1. It looks for open game pages and asks **one** of them to play the matching sound. So three open tabs do not sound three times.
2. The page confirms that the sound is really playing. After 500 ms without a confirmation it counts as not played.
3. If a game page has the focus, it shows nothing. Otherwise it shows the notification: silent if the custom sound played, otherwise
   with the system sound.

This way there is always exactly one sound and no second path through the WebSocket that could deviate.

## Notifications and sounds

| Notification           | Trigger in the code                                                                | Sound                         |
| ---------------------- | ---------------------------------------------------------------------------------- | ----------------------------- |
| Attack on you          | `startAttack`, the same place as `incoming_attack`, only for the defender          | **Alarm:** three urgent tones |
| Your combat is decided | `combat_resolved`, for attacker and defender                                       | **Combat:** deep strike       |
| Research finished      | `research_completed`                                                               | **Done:** bright rise         |
| Construction slot free | `building_completed` or `defense_completed`, and nothing is being built afterwards | **Done**                      |
| Storage full           | `mining_delivery_completed` for a resource that only partly fitted, `storage_full` | **Hint:** two soft tones      |
| Private message        | the same place as `message_received`                                               | **Message:** short ping       |

- All six can be switched off individually and are on at the start. Individual buildings and ships do not notify.
- **Storage full** thus comes only with the delivery that fills the storage for a resource, not with every further one that is lost.
- **No flood:** Identical notifications of the same station replace each other. The sound plays at most once per kind in ten seconds, the
  alarm always.
- **Late ones:** If the server catches up on work after an outage, it reports nothing that is older than an hour. An attack warning
  expires with the arrival, everything else after twelve hours.
- **A click** opens the existing game window or a new one, in the right place: station, combat report, research or conversation.
- Example: “Incoming attack on Frontier Station”, below it “Lands at 21:40”. The service worker converts the time into the player's time
  zone.

**Where the sounds come from:** Short sounds generated in the browser (Web Audio) instead of files. This costs no loading time and needs no
license. If we do not like them, we replace them with files later without changing anything else.

## Settings

A tab of its own, “Notifications”, in the settings window next to “Game” and “Account”:

- **Main switch** for this browser. Only this click triggers the browser's question.
- **Per notification** a switch and a button to listen.
- **Volume**, also completely off.
- **“Send test”** sends a real notification along the whole path. The dialog then says whether it arrived in the browser. If it arrived but
  was not to be seen, it names the Windows settings “Notifications” and “Do not disturb”; the game cannot detect either itself.
- If the browser **blocks** the permission, it says where to switch it on again. The game may not ask a second time then.

All settings apply per browser.

## Server

- **New folder `notifications`** on layer 1 so that messages, combat and tick can reach it. Entry in `LAYERS` and `services/README.md`.
- **Table `push_subscriptions`** (migration `0044`): user, endpoint (unique), two keys of the browser, switched-off notifications, time. At
  most ten per account.
- **Routes:** read the public key, subscribe or change a browser, send a test. Unsubscribing happens in the browser; the service then answers
  with 410 and the server deletes the entry.
- **Sending** with `web-push`, after the commit and without holding up the game move. Two further attempts during a short outage of the
  service. If it reports 404 or 410, the entry is deleted.
- **Keys:** `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, required in production. `compose.yaml` ships a pair for local development that
  production rejects. Replacing them invalidates all subscriptions; the page subscribes again at the next load.
- `known-limit`: If the API crashes exactly between commit and sending, this one notification is lost. An outbox table is worthwhile only
  when that is noticed.

## Security and privacy

- **Check addresses:** The endpoint address comes from the browser, and the server calls it. Only `https` and the known services of Google,
  Mozilla, Microsoft and Apple are allowed. Otherwise somebody could let the server loose on internal addresses.
- **Logging out** ends the subscription of this browser, otherwise the next person sees somebody else's notifications. If another account
  logs in there, the entry changes its owner.
- **Password changed or reset:** all subscriptions become invalid because, like a session, they depend on the `token_version`. The player's
  own browser subscribes again by itself.
- **Deleting the account** removes them as well. `deleteAccount` has to do this itself because the user row stays.
- The content is encrypted, the service sees only the time and the recipient device. Private messages name the sender, not the text.
- The privacy policy gets a paragraph on push services.

## Slices

### 1. The whole path with the attack

Table, routes, sending, service worker, main switch, “Send test”, alarm sound with confirmation and system sound as a fallback, click to the
station. Plus logging out, password change, deleting the account and the privacy policy. After that it shows whether the technology holds.

### 2. Remaining notifications and sounds

The five other notifications with their sounds, a switch per notification, listening, volume, protection against floods.

### 3. Winning players over

A one-time, dismissible hint in the overview when it is worthwhile: after the first attack or when the first long research starts. Never
directly at the first visit.

## Tests

- **Integration:** Only the defender gets the attack warning. Switched-off notifications do not go out. Foreign addresses are rejected. 410
  deletes the entry. Logging out, a password change and deleting the account remove it. An account change in the same browser transfers it.
- **Unit:** Which events result in which notification, and the decision of the service worker for every row of the table above.
- **By hand on the PC:** every row of the table in Chrome, Edge and Firefox on Windows, each with real push. This already works locally because
  `localhost` counts as secure. It also settles how Firefox behaves with a closed window; that is not verified so far.

## Known pitfalls

- **Brave** switches off Google's push service by default. The subscription then fails, and the settings window must say so.
- **First subscription:** In a fresh Chrome profile Google's service needed around 26 seconds, Edge one. The settings window says that it can
  take a while.
- **Private windows** often allow no notifications at all.
- **Safari on the Mac** demands a visible notification for every push. The rule “show none in the foreground” needs an exception there. Not
  part of the first step.

## Not included

Phones and installation as an app, quiet hours (Windows has “Do not disturb”), email, Discord, notifications about attacks on allies, ambience
and effects in the game (backlog item 12 in the [design compass](./design-compass.md#backlog)).

## Sources

- [Sounds: Mozilla bug entry on custom sounds](https://bugzilla.mozilla.org/show_bug.cgi?id=1105222),
  [overview by Pushpad](https://pushpad.xyz/blog/sound-on-web-push-notifications)
- [Push with a closed browser](https://web.dev/articles/push-notifications-faq)
- [Sound only after an input](https://developer.chrome.com/blog/web-audio-autoplay)
- [Freezing of tabs](https://developer.chrome.com/blog/freezing-on-energy-saver)
