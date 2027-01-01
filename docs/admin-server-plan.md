# Admin: state of the server

Status (2027-01-01): implemented. Part of the [admin panel](./admin-panel-plan.md).

## Goal

The operator sees at a glance whether the game runs well, without a shell on the server.

## What the area Server shows

| Line           | Where it comes from                                                                                              | Warning                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Version**    | `RELEASE`, the commit of the image, set in `compose.prod.yaml`                                                   | none                                                         |
| **Backup**     | `deploy/backup.sh` notes each finished dump in the table `backups`. The API gets no access to the files.         | none yet, or older than 26 hours; not outside production     |
| **Simulation** | last finished tick of this process, and how long the oldest due work has been waiting                            | no tick, or work waiting, for more than a minute             |
| **Errors**     | every error in the API log, those of browsers included, counted per hour and message in the table `error_counts` | errors of the server; browsers often fail because of add-ons |

The warnings also appear in “Needs attention” on the overview.

## Decisions

- **Errors without content.** Only the fixed text of a log line is counted, not the message of its cause, which can hold words of a player.
  Counts are deleted after a day; the privacy page says so.
- **Counting is cheap.** Errors are collected in memory and written every 10 seconds, at most 200 different ones at a time.
- **No change to CI.** The commit comes from `IMAGE_TAG`, which the deploy sets anyway.

## Known limits

- Nobody is alerted; the operator has to look.
- If the API or the database is down, the panel is down too. An error that stops the API at its start is only in the log.
- The first backup is noted by the first nightly run or deploy after this version is live.
- Like the live events, the last tick is known only within one API process.

## Checks

- Unit: what an error is counted as, and when the overview warns.
- Integration: sums, limits and deletion of the counts; backup; on time or late.
- Shell: `backup.sh` against a throwaway stack.
- Browser: the area and the warnings.
