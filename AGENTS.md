# ContractPlay agent guidance

- Read `README.md` for project scope and `TODO.md` for current progress before making changes.
- Keep `packages/core` platform-neutral: no UI, browser, native-host, or database imports.
- Prefer existing shared types and APIs; keep game transitions immutable and validate actions in the core.
- Add or update focused tests when implementing behavior, and use commands defined by the workspace. Until root tooling exists, do not invent passing test commands.
- Update `TODO.md` when roadmap status changes. Add completed user-facing behavior or meaningful project setup to `CHANGES.md`.
- For every major bug fix or new feature, bump the version together in the root, client and server `package.json` files and in `apps/client/src-tauri/{Cargo.toml,tauri.conf.json}`. In the same commit, describe the change for players under a dated heading for the new version in `CHANGES.md`.
- When resolving player feedback, add a sanitized entry to `FEEDBACK.md` in the fix commit or when the report is explained. Check the report ID first to avoid duplicates. Record the resolution before deleting a report.
- Keep plans in `docs/superpowers/plans/`; update the relevant plan when scope or architecture changes.
- Keep user-facing docs concise and accurate to the current code. Mark planned capabilities as planned.
- Backup reminders: run `bash scripts/backup-repo.sh` regularly and before risky changes or releases. It saves a verified Git bundle of all refs to `iCloudDrive/Backups/ContractPlay`. Uncommitted files need separate backup. Regularly export all recorded hands from Recent hands using **Export all hands as PBN** and save the PBN file to iCloud; check that the file is present after export. Repository Git pushes are useful but do not replace an independent backup, and hand exports are separate from repository backups.
- Git: commit finished work to `main` and push it directly (feature branches may be merged into `main` locally); no pull request is needed. Pushes to `main` deploy the live site, so run the checks first.
- Refresh the README screenshots (`docs/screenshots/bidding.png`, `play.png`, `hints.png`) when a change visibly alters the table they show (bidding box, status card, seats, cards, hints, or table controls). Take them from the live site or `pnpm web:dev` at a 960×600 viewport with device scale 2 (1920×1200 PNG): `#/mocks/18` (Solo: your call against bots) for bidding, `#/mocks/19` (Solo: declaring against bots) for play, and `#/mocks/18` again with Hints switched on and North's 1♠ clicked for hints. Hide the preview bar (×) and its small `N/36` button first, and update the images' alt text if what they show changes.
