# Deployment and Recovery

For the authorized operator. Do not run against the live host merely to assess the project.

## Existing deployment reference

| Item | Current reference |
| --- | --- |
| Public hostname | `pickleball.batmap.win` |
| Remote SSH alias used by scripts | `batserver` |
| Application directory | `/srv/apps/pickleball` |
| Service | `pickleball` |
| Environment | `/etc/pickleball.env`, root-only |
| Persistent database | `/var/lib/pickleball/rally.sqlite3` |
| Same-host snapshots | `/var/backups/pickleball/` |
| Listener | `127.0.0.1:8812` |

These are deployment-specific details, not portable defaults. Host/account/domain ownership must be transferred separately.

## Release procedure

1. Confirm approved commit and a clean, understood change set.
2. Run [[07 Testing and Evidence]] against it.
3. Take verified database and timestamped code backups before replacing files.
4. Copy committed files, excluding secrets, live databases, virtual environments and unrelated local files.
5. Load production environment, run Django checks/migrations and collect static assets.
6. Restart the service and verify active status, `/healthz`, critical assets and read-only organizer/member access.
7. Confirm existing codes, scores, memberships and attendance are preserved. Record release commit and rollback reference privately.

`deploy.sh` is the provided baseline. It uses `rsync --delete` and a hard-coded SSH target, so review both its destination and exclusions before running. It deploys working-tree files, not automatically an exact Git commit. Do not use it blindly from a dirty checkout.

## Read-only health commands

```sh
systemctl is-active pickleball
journalctl -u pickleball --since '15 minutes ago' --no-pager
```

The public `/healthz` endpoint checks database access and should return `{"ok":true,"backend":"django"}`. Existing `ops/smoke.py` checks against an authorized private snapshot and must not print credentials.

## Backups and restore

`ops/backup.py` uses SQLite's online backup API and runs an integrity check. Daily root-only snapshots retain 30 dates. Repeated backups on one day share the date-based destination, so choose/copy a timestamped recovery point when needed. Same-host snapshots do not protect against host loss.

Restore requires stopping the service, safeguarding the current database/journal files, validating the chosen snapshot, restoring owner/mode, then checking the restarted app. Restoring a snapshot also rolls back scores, profiles and login sessions. Never restore just to undo a code change if users have since written valuable data.

Detailed procedure and legacy Node-to-Django migration caveats: [[Reference/Operations Runbook]].

## Account recovery

Use the authorized operator's `manage.py organizer` command with the loaded environment. Changing that organizer's password through this command revokes its sessions. Transfer new credentials privately, not in the vault or command transcripts submitted with the project.

See [[09 Security and Data]] and [[11 Submission and Acceptance Checklist]].
