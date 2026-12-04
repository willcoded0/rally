#!/usr/bin/env python3
"""Online SQLite backup, integrity checked, 30 daily snapshots retained. Root-only files."""
import datetime, os, pathlib, sqlite3, tempfile
source = pathlib.Path(os.environ.get('SQLITE_FILE', '/var/lib/pickleball/rally.sqlite3'))
folder = pathlib.Path(os.environ.get('BACKUP_DIR', '/var/backups/pickleball'))
folder.mkdir(mode=0o700, parents=True, exist_ok=True)
if not source.exists(): raise SystemExit('Missing SQLite database, refusing empty backup')
name = folder / (datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d') + '.sqlite3')
fd, tmp = tempfile.mkstemp(dir=folder); os.close(fd)
try:
    with sqlite3.connect(f'file:{source}?mode=ro', uri=True) as src, sqlite3.connect(tmp) as dst:
        src.backup(dst)
        if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok': raise RuntimeError('Invalid backup')
        dst.execute('SELECT count(*) FROM league_league').fetchone()
    os.replace(tmp, name)
finally:
    if os.path.exists(tmp): os.unlink(tmp)
for old in sorted(folder.glob('????-??-??.sqlite3'), reverse=True)[30:]: old.unlink()
print(f'SQLite backup verified: {name} ({name.stat().st_size} bytes)')
