# Architecture and Code Map

## Request path

Browser HTML/JavaScript → bearer-token JSON API → Django views/domain → SQLite.

Production: Cloudflare tunnel → Gunicorn on loopback port 8812 → `rally.wsgi:application`. WhiteNoise serves web assets; the main index uses a Django file response. No production Node process is required.

## Code map

| Path | Responsibility |
| --- | --- |
| `public/index.html` | Main UI, routing, settings and league/task screens |
| `public/usability.js` | Request timeouts, error messages, edit guards, modal focus, offline notices |
| `public/sw.js` | Cached app shell, not an offline write queue |
| `rally/settings.py`, `urls.py`, `wsgi.py` | Django configuration and entry points |
| `league/models.py` | Organizer, access-token, venue and league ORM models |
| `league/store.py` | JSON-compatible loading/persistence boundary |
| `league/views.py` | API dispatch, authorization and transactions |
| `league/domain.py` | Scheduling, settings, standings, score locks and serialization |
| `league/session_tools.py` | Attendance, session details and calendar logic |
| `league/places.py` | External venue/address discovery |
| `league/migrations/` | Schema evolution and import compatibility |
| `tests/`, `league/test*.py` | Browser/API/concurrency and backend tests |
| `ops/` | Service, backup and read-only smoke tools |

## Data model and consistency

Organizer credentials use Django password hashers. Leagues, venues and access tokens use ORM rows, with established nested team/session/match structures retained in JSONFields. Domain IDs inside those structures are not separate relational rows.

Writes use SQLite IMMEDIATE transactions to serialize writers across workers. External map requests do not hold the write lock. The status read uses direct token/organizer queries instead of loading all leagues.

## Frontend freshness

Recent league reads are cached in memory for 20 seconds, organizer status for 60 seconds. Mutations invalidate relevant cached reads. Periodic background refresh avoids overwriting active unsaved work or an open dialog. Cold reads and writes still depend on the network. No promise of cross-device instantaneous state should be inferred from cached navigation.

## API conventions

API paths start with `/api/`. Requests use JSON and an `Authorization: Bearer ...` header when needed. Never embed actual token values in example notes. Organizer-only operations require organizer authorization. Member scoring and corrections are scoped to that identity/league.

Useful entry points include `/api/status`, `/api/leagues`, `/api/leagues/LEAGUE_ID`, `/api/join/CODE`, `/api/leagues/LEAGUE_ID/schedule` and `/healthz`. Use source/tests for exact method and payload contracts, not guessed endpoints.

See [[09 Security and Data]] and [[12 Decisions and Change History]].
