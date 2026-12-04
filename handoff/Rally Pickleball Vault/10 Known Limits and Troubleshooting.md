# Known Limits and Troubleshooting

## Settings saved but rounds did not change

Saving configuration alone intentionally leaves the schedule untouched. Use the rebuild choice in Settings. Eight games is not eight fixed-team rounds. See [[04 Scheduling and Rebuilds]]. Do not rebuild if it would discard results you need to retain.

## Failed to fetch after reopening

This means a browser request did not complete. It does not, by itself, identify a cellular-data problem, server outage or authentication failure. The app does not intentionally remove users after a few idle minutes.

Check `/healthz`, server logs, network changes and whether the browser has an older page open. Old builds used the heading “Hmm.” Newer builds use clearer recovery messages. If there are unsaved entries, keep the page open and reconnect first. If no unsaved work is at risk, close/reopen the tab or refresh to load the release. Do not clear site data as the first step, since local access is stored there.

Physical Brave/Pixel background-resume behavior remains a manual acceptance task. Do not blame the user's connection without evidence.

## Save failed or timed out

The current page retains input for explicit retry. A lost response can leave the outcome uncertain even if the server saved. Check the latest result before repeating a destructive or duplicating action. Writes are not automatically replayed.

Drafts live in memory only. Browser/OS termination, clearing storage or reloading can lose unsaved work. Browser unload warnings are best-effort protection, not durable storage.

## Other limits

- Cached shell is not full offline league access or offline scoring.
- Short-lived read caches improve tab speed, not server write latency.
- Attendance does not automatically rewrite games or contact reserves.
- Calendar exports are files, not subscriptions or guaranteed automatic updates.
- Provider outages may affect map search, but manual venue entry remains available.
- Same-host backups are not disaster recovery for total host loss.
- No external alert delivery is documented.
- Physical-device and actual participant testing are not replaced by emulated browser tests.

## Recipient issue report

Record commit, device/browser, route, role, steps, expected/actual result, timestamp/timezone and sanitized error. State whether any result may have saved. Avoid screenshots containing tokens or unnecessary personal information.

See [[07 Testing and Evidence]], [[08 Deployment and Recovery]] and [[11 Submission and Acceptance Checklist]].
