# Testing and Evidence

## Commands from repository root

```sh
npm test
npm run e2e
npm run e2e:usability
npm run e2e:theme
npm run e2e:desktop
```

- `npm test`: Django tests, frontend syntax, API matrix, scheduling/season simulations, practice and attendance concurrency.
- `npm run e2e`: Chromium mobile-sized organizer/player/spectator workflows.
- `npm run e2e:usability`: visible tabs, keyboard activation, safe editing, dialogs, network recovery, member correction and Settings rebuild.
- `npm run e2e:theme`: persistent light/dark preference, mobile headers, protected drafts, QR white background and computed text contrast.
- `npm run e2e:desktop`: adaptive admin workspace, wide/compact layouts, session controls, settings/rebuild safety, resize-preserved drafts and role boundaries.
- `npm run e2e:safari`: WebKit container workflow. Run separately with Docker, and record whether it actually passed for the version being submitted.

## Recorded results for application release 1fcb1d2

Passed on December 1, 2026:

- 30 Django tests, including four schedule-settings tests.
- Full `npm test`, including season simulations and concurrent attendance checks.
- Existing `e2e` role walkthrough.
- Focused `e2e:usability` walkthrough with save/rebuild failure cases.

Specific rebuild acceptance: saving eight fixed-team games leaves existing scores unchanged until explicit confirmation; postpone survives reload; rejected save does not rebuild; rejected rebuild preserves sessions; one confirmed successful rebuild yields eight matches/four rounds in a four-team/two-court fixture and clears the pending flag. Name-only save does not prompt unnecessarily.

These are recorded results, not a guarantee that a fresh recipient environment will pass without setup. Rerun tests on the actual submitted commit.

## Adaptive workspace acceptance, December 1, 2026

The proposed desktop/phone update passed `npm test`, `e2e`, `e2e:usability`, `e2e:theme` and `e2e:desktop` locally against disposable databases. Desktop widths 1024/1280/1440/1920 and compact widths 320/393/768 were exercised. Real API-backed checks covered editing arrival instructions, locking scores, adding a session, targeting a selected session, postponing then confirming a schedule rebuild, roster/invitation navigation, draft-preserving resize and player-only visibility. Desktop Settings was also checked at 1024/1280/1440. A final desktop run additionally verified spectator isolation and actual service-worker caching of the desktop stylesheet in the versioned offline shell. Theme acceptance included 96 computed AA text-contrast pairs.

Deployed with approval on December 1, 2026 as `f83e887`, followed by the narrow native-date-field correction `cf6ffde`. Production code and database backups were verified, service health passed, and the read-only preservation smoke confirmed five divisions, existing scores/join codes, organizer/member tokens and attendance privacy/counts. Public-site browser checks passed at 320/393/1024/1440 pixels for adaptive controls, light/dark appearance, grouped Settings, resize-preserved drafts and cached desktop assets. A real existing member at 1440 pixels received no organizer controls. These checks made no league writes. The correction also passed the desktop suite with populated dates at 320/393/768/1024/1280/1440 and reran theme acceptance.

Browser automation does not establish physical-device or actual older-user comprehension. See [[15 Desktop and Phone Workspaces]] for the layout and release boundary.

## Performance evidence

A matched Chromium experiment for the prior latency fix used deployed versus proposed HTML, the same backend/test data and 350ms artificial delay per API request. Cached Standings/Playoffs/Games switches changed from 961/981/948ms with two requests each to 14/14/15ms with none. It did not measure a physical Pixel, real Brave, cold requests or write latency.

## Manual acceptance still needed

- Actual older participants complete join, find-next-game, scoring and recovery without coaching.
- Physical Pixel/Brave resume after backgrounding, cellular/Wi-Fi switching and app update.
- Physical iPhone QR, Home Screen installation and calendar-import experience.
- Screen-reader user walkthrough and enlarged-text checks.
- Operational restore rehearsal to an isolated database.

Keep evidence sanitized. Never submit browser storage dumps, private screenshots or production database contents as test evidence. Use a newly created demo league.

See [[11 Submission and Acceptance Checklist]] and [[Reference/Low Tech Usability]].
