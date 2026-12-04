# Decisions and Change History

## Design and implementation decisions

| Decision | Reason and trade-off |
| --- | --- |
| Mobile-first, framework-free UI | Small direct interface, but the large inline script needs disciplined maintenance |
| Member joining without full organizer accounts | Fewer barriers, but browser-held access must be protected and recovered carefully |
| Django with JSONField league structures | Preserves existing scheduling/data contracts while using ORM persistence; nested data is not fully normalized |
| SQLite serialized writes | Consistent small-deployment operations; not evidence of unlimited write scalability |
| Manual retry for writes | Avoids silently duplicating or replaying uncertain operations |
| Visible organizer tabs and labeled controls | Reduces hidden actions for non-technical users |
| Explicit schedule rebuild | Preserves existing results until an organizer consents to replacement |
| Persistent pending-rebuild reminder | Saved settings and generated schedule can legitimately differ; make that state visible |
| Self-contained Markdown vault | Handoff works without community plugins or machine-specific configuration |

## Release landmarks

- `37e8e22`: low-tech player/organizer clarity, invalid-code recovery and labeled actions.
- `7b89dc4`: redundant navigation reads removed, edit/dialog/network safety, member team/role correction.
- `1fcb1d2`: rebuilding moved to Settings with save-time choice, score-loss warning and persistent pending status.

Use `git log` for exact commit details. These summaries are not an exhaustive audit trail or future roadmap.

## Open decisions for recipient

Off-server backup destination, alert delivery, long-term ownership/support, durable draft recovery, physical-device acceptance and any broader security/privacy review remain to be agreed. Avoid promising dates or implemented features that are not present in the submitted revision.

See [[06 Architecture and Code Map]], [[10 Known Limits and Troubleshooting]] and [[11 Submission and Acceptance Checklist]].
