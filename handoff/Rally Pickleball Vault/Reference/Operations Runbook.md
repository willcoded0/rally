> Source snapshot: `ops/RUNBOOK.md`. Copied December 1, 2026. Source and later commits take precedence.

# Rally Django operations

## Runtime
`pickleball.service` runs Gunicorn → `rally.wsgi:application` at 127.0.0.1:8812. Cloudflare tunnel unchanged.
Secrets/config: `/etc/pickleball.env`, root-only. Persistent database: `/var/lib/pickleball/rally.sqlite3`.
No Node process is needed in production.

## First migration (rehearse before cutover)
1. Archive the old app and its systemd unit. Copy the legacy JSON to a timestamped root-only backup.
2. Install Python requirements in `.venv`. Create a separate preflight SQLite file, run `manage.py migrate`, then `manage.py import_legacy SNAPSHOT.json` and `manage.py verify_legacy SNAPSHOT.json`.
3. Start preflight Gunicorn on an unused loopback port. Check health, existing admin and member tokens, league payloads, QR SVG and static assets.
4. Stop the old app. Take a final JSON snapshot. Set `/etc/pickleball.env` with a strong generated Django secret, allowed hosts and production SQLite path.
5. Run migrations into the new production database, import the final snapshot and run exact verification. The importer refuses to overwrite nonempty databases.
6. Install `ops/pickleball.service`, reload systemd, start it. Verify the public health check reports `backend: django` and existing tokens still work.
7. Trigger the new SQLite backup and verify restore into a disposable database. Never run both old and new apps writing data on the same public port.

## Rollback
Before any new Django writes: stop Django, restore the archived Node app/unit and start it against the untouched legacy JSON. After users have written to Django, do not simply roll back to JSON (it would lose their new changes). Keep the service stopped and migrate/export the new data before reverting.

## Backups
Daily online SQLite snapshots: `/var/backups/pickleball/YYYY-MM-DD.sqlite3`, 30 retained, root-only. The SQLite backup API captures a consistent live database, then runs `PRAGMA integrity_check`. Old legacy JSON snapshots are retained separately.
Manual: `systemctl start pickleball-backup`.
Check: `systemctl status pickleball-backup.timer`, `journalctl -u pickleball-backup`.
Same-host snapshots do not protect against host loss. An encrypted off-server backup destination is not configured.

## Restore
1. Validate the chosen snapshot: `python3 -c "import sqlite3; c=sqlite3.connect('BACKUP.sqlite3');print(c.execute('pragma integrity_check').fetchone())"`.
2. Stop `pickleball`, take an emergency copy of the current SQLite database (including journal files if any), then restore the selected snapshot to the configured SQLite path.
3. Preserve the existing owner/mode. Start the service and inspect league data.
Restoring rolls back scores, profiles and login sessions to that snapshot.

## Account recovery
With production environment loaded: `cd /srv/apps/pickleball && set -a && source /etc/pickleball.env && set +a && .venv/bin/python manage.py organizer sue NEW_PASSWORD`.
This updates via the ORM without stopping the server and revokes that organizer's existing sessions. Never put passwords into tickets or source control.

## Health and handoff
`https://pickleball.batmap.win/healthz` checks database access and returns `{"ok":true,"backend":"django"}` without exposing user data. External alert delivery is not configured.
Physically test QR joining, Home Screen install, profile photo selection, location permission, scoring and print/PDF on an iPhone. Do not delete demo/user data without approval.
