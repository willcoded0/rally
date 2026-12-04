> Source snapshot: `docs/RECLUB-COMPARISON.md`. Copied December 1, 2026. Source and later commits take precedence.

# Rally vs Reclub: what is worth borrowing?

**Reviewed November 30, 2026.** Rally baseline: commit `9af2221`, including the live Django migration and participant photos. This is a feature and workflow comparison, not a request to implement the recommendations.

## Bottom line

Reclub is positioned as a sports-community platform. Rally is a focused tool for Sue's multi-division pickleball league. The right direction is to borrow the clarity of Reclub's event and participant experience, not turn Rally into a social network.

**The biggest missing piece is the distinction between joining a league and attending a particular week.** Rally knows who joined and who should play. It does not yet know who is actually coming.

My recommended next release: a session Details panel, Going / Not going / Unsure responses, one pinned organizer update, calendar export, and safer roster claiming/recovery. Add a waitlist only if Sue actually has capped attendance or substitute demand. Payments and chat should not be default features.

## Evidence and limits

- **R1:** Reclub's official homepage: broad product positioning, notifications, attendance, payments and community tools.
- **R2:** Official Meets page: team assignments, RSVP and waitlists.
- **R3:** Official Competitions page: registration, seeding, draws and match tracking.
- **R4:** Official Clubs page: club/member management positioning.
- **R5:** Official Community page: limited publicly accessible detail.
- **R6:** User-supplied participant screenshot: portrait groups, team colors, paid/unpaid badges, numbered waitlist, Details / Participants / Results / Chat tabs.
- **A:** Rally implementation inspected in `league/views.py`, `league/domain.py`, `public/index.html`, `REQUIREMENTS.md` and operations documentation.

I did not sign into Reclub or run its organizer workflow. Its exact permission model, automatic waitlist promotion, score locking, refunds, notification settings, pricing, calendar integrations and competition algorithms are **not verified**. A screenshot demonstrates a presentation pattern, not all the behavior behind it. Public marketing claims are not hands-on test results.

## Feature-by-feature comparison

“Not verified” means unknown, not that Reclub lacks the feature. Rally entries describe inspected code, not aspirations.

| Area | Reclub evidence | Rally now | Recommendation |
|---|---|---|---|
| Product scope | Clubs, meets, competitions, community [R1] | Organizer-led seasons and divisions | Keep the narrower focus |
| Event overview | Details tab [R6] | Information split among league header, schedule and Settings | Add one compact session Details panel |
| Participant presentation | Team portraits and colors [R6] | Team cards, circular photos, initials and joined status | Already borrowed; polish rather than rebuild |
| RSVP | Documented [R2] | League membership only | High-value addition per session |
| Attendance | Tracking advertised [R1] | No separate check-in state | Optional organizer check-in after RSVP |
| Waitlist | Documented; numbered in screenshot [R2,R6] | None | Optional capacity-controlled reserve list |
| Team assignment | Documented [R2] | Teams, roster editing, scramble partner allocation | Keep existing engine; improve absence handling |
| Payments | Collection advertised; status badges shown [R1,R6] | No fee or payment state | Manual tracker only if Sue needs it |
| Communication | Squad communication advertised; Chat tab shown [R1,R6] | No announcement or chat feature | Start with pinned announcements, not chat |
| Notifications | Automatic notifications advertised [R1] | Foreground polling on selected league screens | Calendar first; opt-in notifications later |
| Competition entry | Registration advertised [R3] | Join code/QR and participant role/team selection | Add approval/capacity controls where needed |
| Seeds and draws | Documented [R3] | Standings-seeded elimination bracket with byes | Already covered for required formats |
| Match tracking | Documented [R3] | Player scoring, standings and playoffs | Already covered |
| Score provenance | Exact behavior not verified | Submitter, timestamps, edit history, disputes | Preserve this strength |
| Score locking | Exact behavior not verified | Timed locks and organizer session/bracket locks | Clarify lock state, no duplicate feature |
| Round-robin formats | Exact formats/constraints not verified | Circle-method pairing, repeat meetings, court allocation | Do not replace functioning scheduling |
| Scramble fairness | Exact algorithm not verified | Fair sit-outs and partner-repeat avoidance | Preserve and expose useful explanations |
| Multiweek standings | Exact rules not verified | Per-session and cumulative standings | Already covered |
| Member management | Documented broadly [R4] | Organizer People directory, search, filters, CSV and member actions | Add identity/recovery clarity |
| Club discovery | Community growth/discovery advertised [R1] | Private code-based entry | Do not add a public social directory by default |
| Social sharing | Community moments advertised [R1] | Join-link/QR sharing | Consider a result/share card later, not a feed |
| Venue workflow | Exact behavior not verified | Nearby search, local filtering, suggestions, manual address entry and defaults | Retain; keep provider failures graceful |
| Calendar | Not verified | No calendar export | Useful independent improvement |
| Rescheduling | Exact behavior not verified | Session date/label API edits; no complete cancellation workflow | Add explicit changed/cancelled state |
| Cross-device recovery | Exact behavior not verified | Member bearer tokens stored in the browser | Important independent reliability improvement |
| Optional photos | Portraits shown [R6] | Upload, crop/compress, remove, colored initials | Already covered; keep optional |
| Mobile delivery | Native capabilities not assessed | iPhone-oriented installable web app | Keep PWA; test on a physical iPhone |
| Fees, refunds, ratings integrations | Not verified | Not implemented | Do not assume these are required |

## Recommended additions, ranked

### 1. Session Details card: high value, small-to-medium scope

Answer “Where do I go and what do I need to know?” before showing a long game list.

Show date, local start time, venue/address, directions, division/level, arrival instructions and a short organizer note. Use the existing league location and schedule data rather than creating a second event system. Clearly label the selected week.

**Acceptance:** a player can find this week's location and arrival instructions without opening Manage. A changed date is obvious. Missing venue information has an honest empty state. Venue timezone is explicit before calendar exports are generated.

### 2. Weekly RSVP: high value, medium scope

Separate **Joined the league** from **Going this week**. Offer Going / Not going / Unsure. Unknown must remain distinct from Not going. Display a response deadline and let an organizer correct a response with attribution.

For fixed teams, show whether both partners responded. For scramble, give Sue an attendance count before she schedules the session. Do not silently regenerate existing games when someone changes a response.

**Acceptance:** changing Week 2 does not change Week 1; spectators do not count toward playing capacity; late changes are visible; existing results are preserved.

### 3. Safe roster claims and cross-device recovery: high value, medium scope

This is a Rally-specific finding, not a confirmed Reclub capability. Rally currently allows a fresh member record on every join and uses browser-held access tokens. Selecting a listed team/player is not strong identity verification. A replacement phone or cleared Safari storage can therefore lead to duplicate membership or a new claim to an existing playing identity.

For the private-league model, use organizer-approved claims for occupied roster spots, a clearly distinguished new-player path, and an organizer-assisted transfer/recovery flow that revokes replaced access. Never expose member tokens in rosters or use a name alone as proof of identity. Do not require phone numbers/email unless Sue chooses a recovery method that needs them.

**Acceptance:** a second person cannot silently take over an occupied scramble identity; two genuine partners can join a team; substitutes are explicit; recovery preserves score attribution and photos; old transferred access stops working.

### 4. One pinned organizer update: high value, small-to-medium scope

Examples: “Rain delay: start at 7,” “Use the north entrance,” or “Bring a dark shirt.” Give it a timestamp, author, optional expiry and a visible change indicator. Pin it above the selected session's games. Keep a short change history for important schedule notices.

**Acceptance:** players see the latest message, expired notices disappear, only organizers can edit, and “posted” is not represented as proof that everybody has read it. With no push service, a closed app cannot be assumed to have received a notice.

### 5. Add to Calendar: high value, medium scope

Provide an `.ics` export for a session or season. Start with a download, not a subscription service. Include venue, timezone and an appropriate re-entry link without embedding bearer tokens.

**Acceptance:** check Apple Calendar on a real iPhone, daylight-saving boundaries and duplicate imports. Explain that a downloaded calendar entry does not automatically update when Sue changes the schedule. Stable event IDs help, but calendar-client update behavior must be tested.

### 6. Optional capacity and waitlist: high value when needed, medium-to-large scope

Reuse the screenshot's numbered reserve list, but define what the capacity means: **player seats, team seats or session attendees**. Spectators should not consume player slots. Fixed-team partner vacancies and scramble vacancies need different handling.

Start with an organizer-controlled “Offer spot” action. A more automated version needs an expiry, acceptance, decline and a visible offer history. “Automatically promote the next person” without a delivery/acceptance mechanism can create an attendance surprise.

**Acceptance:** simultaneous joins cannot exceed capacity; declining advances the offer; partial teams are handled deliberately; promoting someone does not mutate a completed schedule.

### 7. Cancellation, rescheduling and substitute workflow: high value, medium-to-large scope

This is a gap review, not a verified Reclub feature. Let Sue mark a session cancelled or moved instead of deleting it. Preserve the old date and reason. Distinguish a temporary substitute from permanently moving a player to another team.

Keep historical results tied to the identities that actually played. Require confirmation before regeneration clears scores. Provide a preview of who and what will change.

**Acceptance:** a rainout does not erase history; only future fixtures change; existing locks remain meaningful; a substituted player cannot edit unrelated games.

### 8. Organizer action summary: medium-to-high value, small-to-medium scope

On the organizer home screen, surface only actionable counts: unanswered RSVPs, incomplete teams, unresolved disputes and missing results. Link each count to the relevant filtered view. Rally already has joined counts and disputed-score counts, so extend those rather than introducing another dashboard layer.

**Acceptance:** counts agree with detail screens and distinguish scheduled roster names from registered members. No made-up urgency for completed or archived sessions.

## UI patterns worth borrowing

1. **A clear event identity at the top.** Use a compact blue-tinted header with title, date and venue. Keep white/blue Rally branding rather than copying Reclub's yellow surface.
2. **Participant groups with actual meaning.** Teams first; attendees and reserves in separate groups when those features exist. Never use Joined as a synonym for Going or Paid.
3. **Portrait + name + one main status.** Avoid three badges under every small avatar. Choose the status for the task: RSVP on attendance screens, joined state on onboarding, payment only on organizer finance screens.
4. **A visible reserve order.** Show a small number and clear offer state. Do not rely on greyed-out portraits alone.
5. **Short, task-oriented tabs.** Keep Games / People / Standings / Playoffs; place Details in the header or a compact sheet. Adding Details, Chat, Fees and Attendance as four more top-level tabs would make the iPhone interface worse.
6. **Contextual actions.** Put RSVP beside the session summary and venue directions beside the address. Keep destructive actions in Manage.
7. **Useful empty states.** “No one has responded yet” differs from “No players joined.” Offer the one appropriate action.
8. **Accessible status styling.** Pair color with text/icon, preserve readable contrast and comfortable tap targets, and keep names visible when pictures fail.

## Useful only if Sue asks for them

| Option | Smallest sensible version | Why not default? |
|---|---|---|
| Fee tracking | Optional per-season amount; admin-only Paid / Unpaid / Waived; private note | May be irrelevant; creates sensitive status information |
| Real payment collection | Separate scoped integration after deciding payer, processor, refunds and reconciliation | Much more than a badge; support and financial responsibilities |
| Check-in | Organizer taps Arrived for today's participants | RSVP may already be enough; do not add a second attendance chore unnecessarily |
| Reminders | Calendar export first; optional notification channel later | Requires delivery permissions, subscription lifecycle and failure handling |
| Player statistics | Own recent results and simple performance trend | Scheduling and reliable attendance matter more than extra charts |
| Shareable result card | Division winner/result image with no private membership data | Nice presentation benefit, not a league operation requirement |
| Full chat | Only after announcements prove insufficient | Message storage, unread state, moderation, notification noise and privacy |
| Skill ratings or outside integrations | Optional, explicitly verified integration and consent | Manual beginner/intermediate/advanced already satisfies the requirement |

Avoid public feeds, follower systems, comments, elaborate badges, marketplace features, court booking inventory, a wallet, and a general-purpose club platform. They change Rally's product and maintenance burden rather than improving Sue's immediate workflow.

## Things Rally already handles well

Do not reimplement roster portraits, QR joining, participant visibility, multi-division seasons, cumulative standings, schedule duplication, venue defaults, printable schedules, player score permissions, attribution or score locks. Build on them.

No claim is made that these are better than Reclub's implementation. They are already present and validated against Rally's requirements, while comparable Reclub internals were not available to inspect.

## Suggested sequence without bloat

**Next small release:** Details panel + pinned update + calendar export, with explicit timezone handling. Fix roster claim/recovery ambiguity before expanding self-service registration.

**Next operational release:** weekly RSVP + organizer needs-attention summary. Trial it with Sue's actual league before adding more controls.

**Conditional follow-up:** capacity/waitlist and substitute/cancellation flows, driven by what happened in the trial. Payments only if Sue confirms collecting fees is part of her workflow.

Keep all additions in existing screens or contextual sheets. Do not introduce another bottom-navigation destination merely because a feature exists.

## Handoff checks beyond feature comparison

- Run an actual organizer/player rehearsal on two physical iPhones, including photo selection, denied location permission, QR joining and a cleared-browser recovery case. Browser-engine automation is useful but not a physical-device test.
- Confirm team capacities, attendance rules, late withdrawals and tie-break wording with Sue.
- Keep historical scores immutable through roster and schedule changes unless an organizer explicitly corrects them.
- Off-server backup delivery and external uptime alerts remain operational follow-ups documented in `ops/RUNBOOK.md`; same-host backups are not host-loss protection.
- `REQUIREMENTS.md` has stale pre-deployment wording saying hosting is still on the laptop and old password-hashing wording. Update these before handing over documentation. They do not describe the current live Django deployment.

## Source locations

Primary sources retrieved November 30, 2026. Links are listed as source locators, not claims that signed-in workflows were tested.

```text
R1 https://reclub.co/
R2 https://reclub.co/platform/meets
R3 https://reclub.co/platform/competitions
R4 https://reclub.co/platform/clubs
R5 https://reclub.co/platform/community
R6 User-supplied Reclub participant screenshot in this conversation
A  Local Rally source at commit 9af2221
```
