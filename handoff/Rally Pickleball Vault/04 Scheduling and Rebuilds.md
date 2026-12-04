# Scheduling and Rebuilds

## Games versus rounds

| Format | Setting | Meaning |
| --- | --- | --- |
| Fixed teams | Games / session | Total matches across all courts |
| Scramble | Rounds / session | Number of scramble rounds |

In fixed-team play, rounds are allocated from matches, available courts and team conflicts. For example, four teams on two courts can play eight matches in four fully occupied rounds. Do not treat games divided by courts as a universal guarantee with other rosters or conflicts.

**Auto** uses a complete round-robin match count multiplied by the fixed-team meeting count, or the scramble default of seven rounds. Court and roster constraints still apply. See `league/domain.py`: `schedule_teams`, `schedule_scramble`, `slot_matches`.

## Settings workflow, release 1fcb1d2

1. Change schedule settings in **Manage → Settings**.
2. Select **Save settings**.
3. If the schedule needs rebuilding, a dialog offers **Rebuild now** or **Keep current schedule**.
4. Keeping the schedule saves the configuration only. Existing matches remain untouched and a reminder is shown when Settings is reopened.
5. Confirming rebuild regenerates all sessions using the saved configuration and returns to Games.

The backend compares normalized settings, so sending the same number as text does not spuriously mark it as a new scheduling change. A pending flag is stored in league data. Adding one week does not clear that flag. A successful full rebuild does.

## What rebuild replaces

All current sessions are replaced, including match IDs, scores, session-level details, attendance responses, capacity and announcements stored on those sessions. It is not a way to add rounds while preserving played results. The dialog calls out recorded scores and says the action cannot be undone through the UI. League-level settings such as its confirmed timezone are separate.

Do not rebuild an active real event without organizer approval and a backup plan. Backups are operational recovery, not an in-app Undo.

## Other actions

- **Add another week:** appends a session, does not rebuild old sessions.
- **Reshuffle session:** replaces matches/scores for that session, not all weeks.
- **Duplicate league:** creates another league/code rather than adjusting the original.
- **Print schedule:** output only, does not change matches.

## Failure behavior

A settings save failure retains current form entries and does not open a rebuild confirmation. A rejected rebuild leaves sessions and pending state intact because persistence is transactional. An interrupted network response can be uncertain even when the server succeeded. There is no automatic write replay. Inspect Games before manually retrying an uncertain destructive action.

See [[07 Testing and Evidence]] and [[08 Deployment and Recovery]].
