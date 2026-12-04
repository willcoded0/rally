# Desktop and Phone Workspaces

## Release status

Deployed December 1, 2026 with user approval as application release `f83e887`, followed by `cf6ffde` to keep populated date/time fields inside narrow Settings screens. This release includes the adaptive organizer workspace and retains the black/blue dark mode. These are two responsive layouts of the same application, not two separate databases or desktop installers.

## Phone and tablet

Below 1024 CSS pixels, the existing compact interface stays in place. Organizers still have Manage, Settings and session actions. Players keep their games, roster, standings and playoffs, without organizer-only controls. A narrow desktop browser window also uses this compact layout. On screens 360 CSS pixels or narrower, Settings stacks the date and time fields so native date controls remain readable.

## Desktop organizer workspace

At 1024 CSS pixels and wider, authenticated organizers receive:

- A persistent left sidebar for leagues, all people, venues and organizers.
- League shortcuts for Schedule settings, Edit roster, Invite players, Joined members and Score log.
- An adjacent League controls panel on the league's main tabs, including selected-session editing, attendance, player-score locking, adding a session and printing.
- Side-by-side court scorecards where space permits.
- A grouped, two-column Settings editor and wider league dashboard.
- The same optional black/blue theme as phones.

Click a game to edit its score. Session controls target the selected session, whose name appears immediately above those controls. If no session has been selected, they target the first incomplete session, then the first session. The panel scrolls on shorter desktop windows so the last controls remain reachable.

## Safety and limits

- Screen width does not grant permission. Players and spectators do not receive the organizer workspace, and server permissions remain authoritative.
- Switching window sizes uses CSS, not navigation, so it does not reset a draft.
- Settings remain a single explicit-save form, not autosaving fields. Unsaved-change warnings still apply.
- Saving scheduling settings does not silently replace sessions. Rebuild stays in Settings and requires the existing explicit confirmation. See [[04 Scheduling and Rebuilds]].
- Arrival instructions, attendance and score editing reuse the existing editors and validation.
- Layouts share the same league data. Updates appear on other devices through the application's usual refresh behavior, not a separate desktop synchronization service.
- No manual device-mode override is included. Layout follows the browser viewport.

## Code and evaluation

`public/desktop.css` contains breakpoint-specific presentation. `public/index.html` renders organizer navigation and controls only for authenticated organizer roles. `public/sw.js` includes the stylesheet in the versioned offline shell.

Run `npm run e2e:desktop` from the repository root against its disposable test database. It exercises wide and compact viewports, light/dark themes, session edits, score locking, settings postpone/rebuild, roster/invitation navigation, draft-preserving resize and player permission boundaries. This is browser automation, not physical-device or older-participant usability evidence.

See [[02 Organizer Guide]], [[07 Testing and Evidence]] and [[14 Appearance and Theme]].
