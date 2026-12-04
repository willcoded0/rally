# Rally
Mobile-first pickleball leagues, built with **Django 5.2**, Python, SQLite and a framework-free HTML/JS frontend.

## Recipient handoff
Open `handoff/Rally Pickleball Vault` as a vault in Obsidian and start with `00 Start Here.md`. It contains user guides, architecture, setup, testing, operations, known limitations and a submission checklist. See `handoff/README.md` for validation and portable ZIP packaging. No production credentials or player database are included.

## Run locally
```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
npm start
```
Open http://127.0.0.1:3000. Create the first organizer in the app, or run `npm run admin -- sue PASSWORD`.

## Responsive workspaces
At 1024 CSS pixels and wider, authenticated organizers get a persistent desktop sidebar, visible league/session controls, side-by-side courts and grouped two-column Settings. Narrower windows retain the compact phone interface. Players and spectators never receive organizer controls simply by widening their window. Both layouts share data, permissions, explicit-save forms and the existing rebuild confirmation. `public/desktop.css` owns the breakpoint-specific presentation.

## Architecture
- `rally/`: Django settings, URL routes and WSGI entry point.
- `league/models.py`: Django auth organizer model, access tokens, venues and leagues.
- `league/domain.py`: Python scheduling, standings, playoffs, locking and season rollover.
- `league/views.py`: bearer-token JSON API with the same contract as the original frontend.
- `league/places.py`: Python OpenStreetMap venue discovery/address search.
- `public/index.html`: responsive organizer/player interface, team-first participant portraits and optional profile photos.
- `public/desktop.css`: adaptive desktop workspace, preserving compact phone layouts.
- `public/theme.js`, `public/theme.css`: optional persistent black/blue theme.
- `league/migrations/`: versioned Django database migrations.

League divisions are separate ORM rows. Their established team/match/session structures live in JSONFields to preserve existing data and API compatibility. This is a real Django backend, not a proxy to Node. Django auth stores organizer passwords, and the legacy scrypt verifier upgrades a password to Django's default hasher after a successful login. Existing bearer tokens remain valid.

SQLite uses IMMEDIATE transactions to serialize writes across workers. Map-provider requests run outside those transactions. Photos are cropped and compressed on the client, validated and re-encoded by Pillow on the server to strip metadata, then stored as small JPEGs in the league roster. Initials with four colors remain the default.

## Tests
```sh
npm ci
npm test             # Django tests + frontend syntax + full API matrix + six-week practice season
npm run e2e          # Chromium, iPhone-size workflow, actual Django server
npm run e2e:usability # Navigation, dirty drafts, network recovery and safe schedule rebuilds
npm run e2e:theme     # Persistent theme and computed text contrast
npm run e2e:desktop   # Wide/compact workspaces, real editing and permission boundaries
npm run e2e:safari   # WebKit in Docker
```
Node is only used to run browser/API tests. Production uses Gunicorn and Django, with WhiteNoise serving the frontend/PWA assets.

## Deployment
See `ops/RUNBOOK.md`. `npm run deploy` tests, rsyncs code without touching the database or secrets, runs a database backup/migrations, then restarts Gunicorn. The Cloudflare tunnel and public URL do not change.

Venue autocomplete uses Photon, with nearby discovery through Overpass. Providers can be changed with `PHOTON_URL` and comma-separated `OVERPASS_URLS`. The public Nominatim service is deliberately not used for autocomplete. If map providers are unavailable, local filtering and manual venue entry remain available.

## GitHub Pages
The frontend (`public/`) is published to https://willcoded0.github.io/rally/ by `.github/workflows/pages.yml`. The build sets `window.RALLY_API` in `config.js` to the live Django API at https://pickleball.batmap.win, which allows that origin through `rally/cors.py` (override with `RALLY_CORS_ORIGINS`). GitHub Pages only hosts static files, so the Django backend and database still run on the server.

## Testing the GitHub Pages deployment
`npm run test:all` runs everything (17 suites): Django unit tests, API matrix, season simulations, every browser suite against a local server, every browser suite again against the **live GitHub Pages frontend**, and a read-only production smoke test.
- `tests/pages-mode.js` loads the real published site from GitHub Pages and routes its API calls to a disposable local Django database, so full create/score/edit workflows are tested on Pages without touching production data.
- `tests/pages-smoke.js` (`npm run test:smoke`) checks 52 things on the real deployment: every asset, icons, manifest, service worker, CORS allow/deny rules, auth refusals, phone/tablet/desktop in light and dark mode, offline behaviour. It only reads production, apart from one intentionally failed login.
