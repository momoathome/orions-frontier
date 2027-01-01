# Admin: grants and announcements

Status (2027-01-01): implemented. Part of the [admin panel](./admin-panel-plan.md).

## Goal

The operator can make up for a mistake or an outage, and can tell all players something in the game.

## Grants

- **Where:** a third button next to “Rename station” and “Move station”, for every standing station.
- **What:** any amount of each resource and of each ship, in one go.
- **Only what fits.** The storage and the hangar keep their limits, like for the rewards of the beginner missions. If one part does not
  fit, nothing is given, and the message says what the limit is. So a grant is never lost in part without anybody noticing.
- **The player is told** in the logbook and in the return report (`operator_grant`). Open tabs show the new stock at once.
- **Log:** `admin_actions.granted` keeps what was given. Like all actions: same transaction, no reason, no password.
- Granted ships and resources count for Influence like all others, but not as built or mined, so they move no achievement.

## Announcements

- **One form:** a headline, an optional text, and until when the banner shows.
- **Without a text** it is a notice, such as “Short update today at 20:00 CET”. It disappears when its time is over.
- **With a text** it is news, such as what changed in an update. The banner links to the new **News** window (account menu), where the 20
  newest stay after the banner is gone.
- **Banner:** one line above the whole game, also for players without a station. One at a time, notices first. Players can close it;
  reading the news closes it as well.
- **Changing it:** the operator can edit and delete announcements. A changed headline shows the banner again, also to those who closed it,
  because the time of an update may have moved.
- **New players** get no banner for news from before their signup.
- **Live:** the event `announcements_changed` goes to everyone online; others see it when they next open the game.
- **No entry in `admin_actions`:** it concerns no player, and the announcement is its own record.

## Technology

- **Migration `0059_grants_and_announcements`:** column `granted` and table `announcements`.
- **Module `announcements`** in layer 1 owns the table.
- **Routes:** `GET /me/announcements` for players; `GET`, `POST`, `PUT /:id` and `DELETE /:id` under `/admin/announcements`.
- The text is shown as plain text with its line breaks, never as HTML.

## Not included

- Grants to many players at once. That needs rules for full storages and for who is meant; the grant per station comes first.
- Push notifications or mails for announcements.
- Publishing at a later time.

## Known limits

- Closed banners are remembered per browser, so another device shows them once more.
- If the answer to a grant is lost, the window cannot tell whether it was given; the log on the account tab can.

## Checks

- Integration: a grant arrives once in stock, fleet, logbook and log; one that does not fit changes nothing; two at the same moment stay
  within the storage.
- Integration: who sees which announcement, and until when; only admins write them.
- Unit: which banner shows, closing it, and its return after a changed headline.
- Browser: both with an admin and a player at the same time.
