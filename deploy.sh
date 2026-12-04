#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npm test
rsync -az --delete --exclude node_modules --exclude .venv --exclude '*.sqlite3*' --exclude __pycache__ --exclude .env --exclude data.json --exclude .git ./ root@batserver:/srv/apps/pickleball/
ssh root@batserver 'bash -s' <<'REMOTE'
set -euo pipefail
cd /srv/apps/pickleball
python3 -m venv .venv
.venv/bin/pip install --disable-pip-version-check -r requirements.txt >/dev/null
if [ ! -f /etc/pickleball.env ]; then
  umask 077
  printf 'DJANGO_SECRET_KEY=%s\nSQLITE_FILE=/var/lib/pickleball/rally.sqlite3\nDJANGO_ALLOWED_HOSTS=pickleball.batmap.win,localhost,127.0.0.1\n' "$(.venv/bin/python -c 'import secrets;print(secrets.token_urlsafe(64))')" > /etc/pickleball.env
fi
set -a; source /etc/pickleball.env; set +a
.venv/bin/python manage.py check
# First Django deployment must be performed with the rehearsed migration procedure.
if [ ! -f "$SQLITE_FILE" ]; then echo 'Run migration cutover procedure first (ops/RUNBOOK.md)'; exit 1; fi
python3 ops/backup.py
.venv/bin/python manage.py migrate --noinput
.venv/bin/python manage.py collectstatic --noinput >/dev/null
install -m 644 ops/pickleball.service /etc/systemd/system/pickleball.service
systemctl daemon-reload
systemctl restart pickleball
systemctl is-active pickleball
REMOTE
curl --retry 10 --retry-delay 1 --retry-connrefused -fsS https://pickleball.batmap.win/healthz
printf '\nLive: https://pickleball.batmap.win\n'
