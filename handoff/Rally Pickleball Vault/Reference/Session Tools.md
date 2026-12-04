> Source snapshot: `docs/SESSION-TOOLS.md`. Copied December 1, 2026. Source and later commits take precedence.

# Session tools

The five additions live within Games. No bottom-navigation destination, payments system or chat was added.

## Organizer
1. Select the week, then open **Details & calendar → Edit session details**.
2. Enter arrival instructions and confirm the **venue's** timezone, which applies to all weeks in that division. Do not choose the phone's timezone unless that is also where the courts are.
3. Leave player capacity at **0** for no cap. A positive cap counts individual joined players, not teams or spectators. It cannot be reduced below the number already going.
4. Add a short pinned update, optionally expiring after 1 hour, 24 hours or 7 days. Leaving its text blank removes it. Only organizers see recent update history.
5. **View responses** lists joined players, their teams, responses and numbered reserves. Organizers can correct responses; latest editor/time is shown to organizers.
6. A player on the waitlist stays there when someone withdraws. Agree on the vacancy outside the app, then select **Confirm place**. This records the organizer's confirmation. It does not contact the player or send a push notification.

Capacity and instructions are per session. A newly generated/duplicated week starts with no cap, no RSVP responses and no pinned update. League timezone is retained when a league is duplicated.

## Player
Choose **Going**, **Not going**, or **Unsure** for each week. A response does not change your scheduled games. Going joins a numbered waitlist when full or when reserves are already waiting under an active cap. Retrying Going does not move you ahead or silently confirm a vacancy. Not going or Unsure leaves the queue; joining it again goes to its end.

A waitlisted player still needs organizer confirmation. Turning off the capacity cap does not silently promote existing reserves. Spectators and sibling-division visitors can view responses but cannot occupy a playing place or change a player's response.

## Calendar
Export the selected session or all sessions in the division using **Details & calendar**. The organizer must confirm a valid venue timezone first, and selected sessions must have dates. Exports contain dates, approximate scheduled duration, venue, arrival instructions and a token-free app link.

The `.ics` uses stable event UIDs and sequence numbers for detail/date changes. Import behavior varies between calendar clients. Downloads are snapshots, not subscriptions. A reschedule requires a fresh download; the UI does not promise automatic calendar updates. A nonexistent daylight-saving start time is rejected instead of silently shifting it.

Automated Chromium and WebKit workflows exercise the file download. A physical iPhone remains the acceptance check for Safari-to-Apple-Calendar import and the Home Screen installation experience.

## Safety and persistence
Existing leagues need no data migration: absent session fields mean uncapped capacity, unanswered RSVP and no organizer pin. Session tools never rewrite match scores, partners, courts or brackets. Django's existing serialized SQLite transactions enforce capacity and queue order across concurrent requests. Responses for removed/spectator members are excluded from counts. No member bearer tokens or rollover secrets are exposed by attendance or calendar APIs.

API paths (all under `/api/leagues/LEAGUE_ID`):
- `GET /sessions/SESSION_ID/attendance`
- `PUT /sessions/SESSION_ID/rsvp` with `status`; organizers additionally supply `memberId`
- `PUT /sessions/SESSION_ID/promote` with organizer-selected `memberId`
- `PUT /sessions/SESSION_ID/details` with `notes`, `timezone`, `capacity`, `announcement`, optional `expiresAt`
- `GET /calendar?session=SESSION_ID`, or `/calendar` for all weeks

Tests: `manage.py test` → `SessionToolsTests`; `node tests/sessions.js` for real HTTP concurrency; `npm run e2e` and `npm run e2e:safari` for phone workflows. `npm test` includes the concurrency gate.
