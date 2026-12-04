# Local Setup

Run from the accompanying repository root, not from this vault. Use a disposable copy and database for assessment.

## Prerequisites

Python with `venv` support and Node/npm for tests. Production runs Python, not a Node application server. Dependency versions are pinned in `requirements.txt` and `package-lock.json`. The recorded local acceptance environment used Python 3.14 and Chromium 156. Compatibility with other environments should be checked rather than assumed.

## Install and start

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm ci
.venv/bin/python manage.py migrate
npm start
```

Open `http://127.0.0.1:3000` and create the first organizer in the empty installation. These commands use POSIX paths. Windows environments need the corresponding virtual-environment executable paths.

The default local database is `rally.sqlite3` at the repository root. It is ignored by Git. To isolate it, set `SQLITE_FILE` to a disposable absolute path before running migrations and the server. Do not point local experiments at a production backup containing personal information without authorization.

## Configuration

| Variable | Purpose |
| --- | --- |
| `SQLITE_FILE` | Database path |
| `DJANGO_SECRET_KEY` | Production secret, required to replace the development fallback |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated accepted hostnames |
| `DJANGO_DEBUG` | Set to `1` only for local debugging |
| `PHOTON_URL` | Optional address-search provider override |
| `OVERPASS_URLS` | Optional comma-separated nearby-map provider overrides |

Keep production secrets out of shell history, screenshots, repository and submission bundle. See [[09 Security and Data]].

## Browser tests

`npm run e2e` and `npm run e2e:usability` need Playwright's matching Chromium installation. Test scripts use `playwright-core` and a local browser-cache discovery convention. Inspect their launcher if your browser path differs. `npm run e2e:safari` uses the Docker image specified in `package.json`, not the local Safari app.

If dependencies or browser installation fail, record the command, platform and sanitized error. Do not report unrun tests as passed.

See [[06 Architecture and Code Map]] and [[07 Testing and Evidence]].
