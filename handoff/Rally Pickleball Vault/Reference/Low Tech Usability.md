> Source snapshot: `docs/LOW-TECH-USABILITY.md`. Copied December 1, 2026. Source and later commits take precedence.

# Low-tech usability pass, November 30, 2026

## Method and limits

Task-based heuristic review for a player or organizer unfamiliar with apps, supported by the existing mobile Chromium role walkthrough and realistic season tests. This is not an observed study with older adults and does not establish that all users will find the product easy. Production data was not used or changed.

## Barriers addressed

| Task | Barrier | Change |
| --- | --- | --- |
| Enter a league code | Blank/partial submission did nothing | Explain the six-character format and return focus to the input |
| Recover from a bad invitation | Error relied on recognizing a back arrow | Visible Try another code and My leagues actions |
| Open a league on a new device | Join-first message had no next action | Visible Enter league code action |
| Join the correct team | First team was silently selected | Explicit Choose your team, with inline guidance before submission; new-team creation remains available |
| Join without duplicate taps | No indication that submission was processing | Joining state, disabled repeated submission, retry enabled after failure |
| Get help as a player | Help route redirected non-organizers home | Public help route and labeled Help navigation |
| Create a league | Icon-only main action; repeated taps could create duplicates | Labeled New league button and Creating league state |
| Invite participants | QR jargon described the action instead of its purpose | Invite players label, retaining QR and link sharing |
| Rebuild a schedule | Technical action label | Rebuild schedule, retaining score-erasure warning and confirmation |
| Enter an organizer password | Difficult to check typing | Optional Show password / Hide password control |
| Read and tap comfortably | Small supporting text, clipped secondary information and several small targets | Larger supporting text, wrapping row descriptions, 44px minimum on updated compact controls |
| Notice feedback | Success messages vanished after 1.8 seconds | Five-second status messages; form errors announced as alerts |
| Use assistive input | Several visible labels were not associated with inputs | Associate field labels with inputs, label join selectors, retain focus outlines and reduced motion |

## Capabilities preserved

No new account, email, phone, installation, or payment requirement. Players can still join an existing team or create a new one. Spectators remain view-only. Organizers retain roster management, score corrections, printing, calendar, schedule controls, settings and playoffs. Destructive confirmations remain in place.

## Follow-up validation

Observe actual participants completing join, find-next-game, post/correct-score, RSVP and organizer-invitation tasks without coaching. This is the necessary next step for measuring real comprehension rather than inferring it from automated checks.

## Second pass: navigation, safe recovery and self-correction

Proposed after the November 30 deployment, pending approval for release.

- All organizer sections are visible without sideways scrolling, including Manage. League tabs have 44px targets, tab semantics and keyboard navigation.
- Dialogs have a labeled Close action, a name, trapped keyboard focus, inert background and trigger-focus restoration. Leaving changed forms or dialogs asks before discarding. Reload/close protection is best-effort browser behavior, not persistent draft storage.
- Offline and failed-save messages retain entered scores and other fields in the current page. Writes are never automatically replayed. Explicit retry, timeouts, duplicate-write blocking and busy controls reduce accidental duplicate actions. Uncertain writes invalidate cached league data.
- Players can correct their own team/player assignment or switch between player and spectator through My details without creating another membership. The same token and membership ID remain. Historical games and scores remain unchanged. Spectator changes release attendance seats and do not silently reclaim them later.
- Organizer removal names the person and consequences before confirmation. Failed removal retains the dialog for retry. Removal revokes the token and clears attendance, without deleting game history.
- Recent league reads are cached in memory for 20 seconds, authentication status for 60 seconds. Mutations invalidate relevant reads, and the periodic refresh updates idle views. Unsaved work is not overwritten by polling. People reads run alongside league reads instead of serially. Status no longer loads the complete league store under a write lock.
- Late responses cannot replace a newer league, invitation, dashboard or organizer directory screen. Optional venue suggestions can fail without preventing manual setup.

### Validation and limits

`npm test` covers backend permissions, membership correction, RSVP cleanup, preserved scores and schedules, status reads and existing season simulations. `npm run e2e` covers existing organizer/player/spectator journeys. `npm run e2e:usability` adds 320/393/560px tab visibility, keyboard activation, dirty-navigation cancellation, modal focus, offline score retry, invitation failures, role/team corrections and removal recovery in disposable databases.

A matched Chromium benchmark using the deployed HTML versus the proposed HTML, identical backend/test data and 350ms artificial delay per API request measured Standings/Playoffs/Games switches at 961/981/948ms before and 14/14/15ms after. Baseline switches made two requests each, proposed recent-cache switches made none. This measures cached tab navigation in emulation, not physical Brave/Pixel performance, cold loads, or all actions. Mutations and uncached reads still require the network.

Actual older participants, physical-device Brave testing, OS-killed draft recovery and a screen-reader user study remain outside automated acceptance. No production data was changed by the browser tests.
