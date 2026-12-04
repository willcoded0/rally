> Source snapshot: `REQUIREMENTS.md`. Copied December 1, 2026. Historical labels and verification claims should be checked against the current UI and test evidence.

# Rally League: requirements checklist

Every line of the organizer's notes, mapped to what was built and how it is verified.
Tests: `npm test` (API + full league simulation), `npm run e2e` (iPhone-sized walkthrough in Chromium) and `npm run e2e:safari` (same walkthrough in Safari's WebKit engine via Docker; works on Arch/CachyOS where `playwright install-deps` can't).

| # | Requirement (from notes) | How Rally handles it | Verified by |
|---|---|---|---|
| 1 | Levels: beginner, intermediate, advanced | Picked per division at creation, editable in Settings | sim: matrix of all 9 division x level combos |
| 2 | Divisions: women's, men's, mixed | Same as above, shown as badges everywhere | sim matrix, e2e |
| 3 | "Tell the app what league she's doing, what division" | **League** (e.g. "Fall League") holds one or more **divisions**; tap a 3x3 grid to pick them | sim "Seasons", e2e multi-division create |
| 4 | All players need to be in the same league | Every division lives under one league; players can browse sibling divisions read-only via a division switcher | sim: sibling view allowed, scoring blocked, outsiders blocked; e2e |
| 5 | Scramble (random people) | Scramble format: random partners each round, 4 per court, fair sit-outs, avoids repeat partners | sim: 4 distinct players, play counts within 1 |
| 6 | Choose number of games (4 men's teams, wants 16 not 12) | "Games / session" is any number; schedule cycles round robins to hit it exactly | sim: 16 games, each team plays 8 |
| 7 | 8 teams playing each other twice, only 3 courts | "Play each team N times" + "Courts" | sim: 56 games, each team 14, each pair exactly twice, court max 3 |
| 8 | Players / games / courts variables | All three on the create screen with a live estimate of games, hours and games per team | e2e screenshot |
| 9 | Time format: one day or over 4 weeks | Sessions (weeks or days) + days apart + start date/time; rounds get clock times | sim: dates 7 days apart, one-day event labelled "Event" |
| 10 | Admin password | First run creates the admin; Django PBKDF2 passwords, with legacy scrypt verification and upgrade on login | sim: wrong password rejected, setup locks |
| 11 | Co-admin with same rights, add at will | Team tab: add/remove co-admins; identical permissions | sim: co-admin schedules, removed co-admin locked out, can't delete last admin |
| 12 | Join code + QR, unique per division per level | Every division gets its own code like `WN-K7QX` and QR; no O/0/1/I/L/S/5/B/8/Z/2; case and dash insensitive | sim: unique codes, lowercase/no-dash/spaces work; e2e |
| 13 | Spectators can't change scores | Join as Player or Spectator; spectators see a view-only notice, cards are locked | sim 403s; e2e |
| 14 | Players enter their own scores | Players can only score games their team is in; ties, negatives, decimals rejected | sim + e2e |
| 15 | Round robin auto-populated | Circle-method round robin, no team double-booked in a round, packed onto courts | sim invariants on every league |
| 16 | Standings by win/loss and total points | Scoreboard standings: W-L, points for/against, +/-; per week and cumulative | sim: W/L and PF/PA totals balance |
| 17 | 4-week league, same opponents, different order | Every week is the same pairings reshuffled | sim: identical pair sets, different order |
| 18 | Cumulative 4-week total sets brackets | Playoffs tab seeds a bracket (with byes) from cumulative standings; winners advance automatically | sim: champion produced |
| 19 | Duplicate the league / tournament | Duplicate a whole league (all divisions) or one division or one week; keep or clear rosters; new codes | sim: duplicate season clean |
| 20 | Location template | Venues tab: name, address, courts, usual start time, game length | e2e |
| 21 | "Trains off what she does and autofills" | New league form fills from the venue template plus her most common past settings there (recency-weighted) | sim: suggest works |
| 22 | 4 players play at a time | Doubles: teams of 2 in fixed-team format, 4 per court in scramble | sim |
| 23 | Main users on iPhone | Installable from Safari (Add to Home Screen hint), full screen, safe areas, SF system font, 16px inputs (no zoom), edge-swipe back, 44pt targets, VoiceOver labels | e2e iPhone checks |
| 24 | Look and feel | White and blue, scoreboard-style score cards, layered screens with bottom sheets | e2e screenshots |

## Deployment and delivery
- **Hosting:** live over HTTPS at `pickleball.batmap.win`, running Django/Gunicorn on batserver. A native App Store build remains outside scope.
- **App Store app:** this is a home-screen web app. A native App Store build needs a Mac with Xcode and an Apple developer account.

## Organizer visibility of members
| Requirement | Feature | Test |
|---|---|---|
| Admin sees everyone who joined each division | People tab (all divisions, grouped, search, filter, CSV export); "Who's joined" at top of Manage; joined counts on dashboard and team roster | sim "admin roster lists joined members", "dashboard joined counts"; e2e People tab + search |
| Member tokens never exposed | `GET /api/members` strips tokens, admin-only | sim "roster never leaks member tokens", "player cannot read roster" |

## Django migration and participant profiles
| Requirement | Implementation | Verification |
|---|---|---|
| Backend built with Django | Django views, auth model/hashers, ORM SQLite persistence, Python league rules and venue search, Gunicorn WSGI | Django test suite plus all existing API/e2e workflows targeting Django |
| Preserve existing leagues and access | one-time legacy JSON importer and exact comparison command | MigrationTests, preflight import comparison, authenticated production smoke checks |
| Participant UI inspired by supplied Reclub reference | team groups, circular portraits, joined/not-joined status chips, white/blue Rally theme | iPhone-sized participant screenshots and browser workflow |
| Optional profile pictures | device photo selector, crop/compress, server decode/re-encode, remove photo and colored initials | ProfileTests, e2e upload/reload/remove |

## Five lean session additions
| Requirement | Implementation | Verification |
|---|---|---|
| Weekly RSVP | Going / Not going / Unsure, independent per session, unknown kept distinct; organizer correction with latest attribution | SessionToolsTests; iPhone browser week switch; concurrent HTTP requests |
| Session details | Selected week's date/start, venue, arrival instructions and confirmed venue timezone; no extra navigation tab | SessionToolsTests; organizer edit browser workflow |
| Pinned organizer update | Per-session text, author/time, optional expiry, removal, last 20 changes visible only to organizers | Pin expiry/history/permission tests; browser XSS fixture |
| Add to Calendar | Authenticated session or season `.ics`, stable UIDs, UTC conversion from confirmed IANA timezone, folded UTF-8 and escaped text, no tokens/codes | Calendar unit tests for DST/overnight/missing dates/escaping/privacy; browser file download |
| Optional waitlist | Per-session individual-player cap (0 off), ordered queue, no automatic promotion; organizer confirms agreed places | 30 simultaneous RSVPs at capacity 5 and simultaneous promotions for one vacancy; browser join/withdraw/confirm flow |

RSVP is not check-in and never regenerates games. Announcements do not send push notifications. Calendar files are snapshots, not subscriptions. Waitlist promotion records organizer confirmation, not an in-app offer or acceptance handshake. Native Apple Calendar import still needs a physical-iPhone check.
