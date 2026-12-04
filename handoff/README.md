# Project handoff

Open `Rally Pickleball Vault` as a vault in Obsidian, then read **00 Start Here**. This folder contains recipient-facing Markdown documentation for players, organizers, developers and operators, with source-document snapshots and an eventual submission checklist.

No community plugins, real player data, credentials or database are included. The vault is designed to work separately from the repository, though the repository is required to run the application.

## Validate and package

From the repository root:

```sh
python3 handoff/package_vault.py
python3 handoff/package_vault.py --zip
```

The second command produces `handoff/dist/Rally-Pickleball-Handoff.zip` and its SHA-256 manifest. The archive contains the vault, not the application source. Include both when submitting the project. Generated archives are ignored by Git and should be regenerated after documentation changes.

The validator checks wiki links, duplicate note names, basic secret/path patterns and portable config. It is not a comprehensive secret scanner or a substitute for reviewing the final submission. Packaging uses an allowlist of Markdown notes plus `.obsidian/app.json`, so private workspace/plugin state is not included.

Application release covered: `298c8ee`. Update the vault's dated evidence and reference snapshots before eventual submission. See **13 Documentation Maintenance** inside the vault.
