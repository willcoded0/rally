# Rally Pickleball Project Handoff

A practical guide for the person receiving the project. This folder is a self-contained Obsidian vault, not the running application.

**Documentation prepared:** December 1, 2026. **Application release covered:** `72b1556`, including settings-based schedule rebuilding, black/blue dark mode and adaptive desktop/phone workspaces. Check Git history for later changes before relying on release-specific details.

## Open this vault

In Obsidian, choose **Open folder as vault** and select **Rally Pickleball Vault**. No community plugins, account or sync service is required by this vault. The Markdown files are also readable without Obsidian. Linked source snapshots under `Reference` travel with the vault.

## Choose your path

- **Receiving or assessing the project:** [[01 Project Overview]], then [[11 Submission and Acceptance Checklist]].
- **Running a pickleball event:** [[02 Organizer Guide]] and [[04 Scheduling and Rebuilds]].
- **Playing or watching:** [[03 Player and Spectator Guide]].
- **Developing locally:** [[05 Local Setup]], [[06 Architecture and Code Map]], [[07 Testing and Evidence]].
- **Operating the live service:** [[08 Deployment and Recovery]], [[09 Security and Data]], [[10 Known Limits and Troubleshooting]].
- **Desktop and phone layouts:** [[15 Desktop and Phone Workspaces]] describes the organizer workspace and its deployment status.
- **Appearance:** [[14 Appearance and Theme]] explains the optional black/blue palette and its release status.
- **Understanding decisions:** [[12 Decisions and Change History]].

## Important boundaries

- Rebuilding a schedule replaces existing sessions and their scores, details and attendance. It is not a harmless refresh.
- This handoff contains no database, real player roster, credentials, bearer tokens or production environment file. Obtain necessary access privately from the owner.
- Production paths are operational reference, not permission to change the service. Use a disposable local database for evaluation.
- Automated browser checks are not proof of actual older-user comprehension or physical Pixel/iPhone behavior.

## Source of truth

The following are historical/source snapshots, not a promise that every old checklist or UI label is current:

- [[Reference/Repository Readme]]
- [[Reference/Requirements Checklist]]
- [[Reference/Operations Runbook]]
- [[Reference/Session Tools]]
- [[Reference/Low Tech Usability]]
- [[Reference/Reclub Comparison]] (historical comparison, not a current feature-gap list)

Code, migrations, requirements and test scripts in the accompanying repository take precedence over descriptive notes. `Reference` contains copies of the repository's detailed documentation as of preparation. See [[13 Documentation Maintenance]] to keep these copies current.
