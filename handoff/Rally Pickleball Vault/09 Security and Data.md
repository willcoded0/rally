# Security and Data

## Access model

Organizers authenticate with a username/password and bearer token. Members join by league invitation and receive a token scoped to their membership. The browser stores access locally. Treat tokens like passwords. Removing a member revokes their token. There is no intentional short inactivity timeout.

Django stores password hashes, not plaintext organizer passwords. Legacy scrypt hashes can be upgraded on successful login. The development secret fallback in settings is not suitable for production.

## Information in the application

Names, team assignments, scores, optional portraits, attendance and organizer notes may be personal data. Participant-visible information is part of the product. Organizer-only history and private tokens must not leak into participant APIs or public exports. Calendar links do not contain member tokens.

Portraits are cropped/compressed by the client, then validated/re-encoded with Pillow server-side to strip metadata. This is not a full privacy or security certification.

## Handoff exclusions

Do not include:

- `/etc/pickleball.env`, `.env` or secret keys.
- Production SQLite files, database journals or legacy JSON snapshots.
- Browser localStorage/sessionStorage exports or access-token dumps.
- Real player photos or rosters in demo/test fixtures without permission.
- Private service logs, SSH keys or passwords.
- Machine-specific Obsidian workspace state, community plugins or sync configuration.

Use fictional demo people and a fresh disposable database for assessment. The vault config only enables ordinary Markdown linking and stores attachments locally.

## Access transfer checklist

Identify who owns hosting, DNS/tunnel, repository and backups. Transfer each through its proper administrative channel. Provision recipient access with appropriate scope and revoke obsolete access after acceptance. Do not assume source delivery transfers the live service.

## Unfinished operational work

Encrypted off-server backups and external alert delivery are not configured in the documented deployment. A full independent security assessment and jurisdiction-specific privacy review have not been established by the test results. Do not claim compliance certification from this documentation.

See [[08 Deployment and Recovery]] and [[10 Known Limits and Troubleshooting]].
