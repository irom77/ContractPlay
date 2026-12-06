# Restore readable HCP badges

## Goal

Show each hand's high-card-point total in the gold badge beside the player's name.

## Feedback reports

- `93ea0aef-4502-4cb0-868a-9d8099e1182c` — **Missing hcp**. The screenshot shows four empty gold badges on a completed hand where the deal is face up.
- `96c6c49a-b730-42a8-96d4-093309e10a4b` — **Yellow labels**. The screenshot shows the same empty gold badges during card play. The report asks what they are for.

These screenshots show one visible defect in both the result and live table states. The badges are HCP labels; their text is not legible.

## Evidence and likely cause

`TableView` renders `.hcp-badge` with the calculated `{points} HCP` text. The base rule in `apps/client/src/styles.css` gives the badge a gold background and dark text, but a later unscoped `.hcp-badge { color: var(--gold); }` rule overrides the text color. This makes the values blend into the background in both screenshots.

## Expected behavior

Keep the gold badge background and render its HCP text with a contrasting dark color in every state where the badge appears.

## Scope

- Remove or correct the conflicting `.hcp-badge` color declaration in `apps/client/src/styles.css`.
- Add a focused stylesheet regression test confirming the final `.hcp-badge` rule keeps the dark foreground token.
- Keep the existing TableView coverage for HCP values in completed deals and MiniBridge play; the supplied screenshots confirm the badge appears in both reported states.

## Verification

`pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm web:verify` pass. The current README screenshots do not show these seat HCP badges, so they do not need refreshing.

## Status

Complete.
