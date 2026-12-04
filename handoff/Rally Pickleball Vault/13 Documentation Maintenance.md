# Documentation Maintenance

## Structure

Top-level numbered notes are curated recipient guides. `Reference` contains copied source documents so the vault stays useful outside the repository. `.obsidian/app.json` contains minimal portable preferences. No community plugins, workspace/session state or credentials are included.

## Updating before submission

1. Check actual UI/source and record the new release in [[00 Start Here]].
2. Rerun tests and update [[07 Testing and Evidence]] with observed, dated results.
3. Update feature guides and known limitations when behavior changes.
4. Refresh the Reference copies from `README.md`, `ops/RUNBOOK.md` and relevant `docs/` notes.
5. Check all wiki links resolve within the vault and that filenames are unique.
6. Scan for secrets, private data, external machine paths and missing license information.
7. Regenerate the portable ZIP if one is supplied, excluding recipient workspace state.
8. Commit documentation changes with the code they describe.

Reference snapshots are documentation, not bundled source or executables. Always run commands from the actual repository. Avoid editing only a Reference copy while leaving the repository's operational source note stale.

## Safe feedback loop

Prefer reproducible tests and a sanitized demo. State whether evidence is automated, simulated or physical. Keep incomplete checklist items unchecked until the recipient or operator actually performs them.

See [[11 Submission and Acceptance Checklist]].
