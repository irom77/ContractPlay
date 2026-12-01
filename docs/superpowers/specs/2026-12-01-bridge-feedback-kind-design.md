# Bridge decision feedback category

## Intent

Let players report a questionable bid, lead, or card-play choice without labeling it as an app malfunction. Keep Bug for broken behavior and Enhancement for requested product changes.

## Approach

Add a `bridge_issue` feedback kind labeled **Bidding or play issue**. Keep the existing feedback form, private admin inbox, and report details; migrate the D1 constraint while preserving all existing records. Classify the first report as a bidding or play issue after reviewing its deal and auction. This report describes West leading ♣Q from ♣AQJ against 1NT rather than ♠J from ♠JT95; both are sequence leads, and the bot currently prefers the higher honor sequence. Do not change bot play based on this report alone.

## Constraints

- Preserve existing report data and admin-only access.
- Keep existing `bug` and `enhancement` values valid.
- The category describes the concern; triage decides separately whether behavior is a defect, a valid choice, or a bot limitation.

## Scope

Update intake validation, client selection, admin labels, tests, migration, and user-facing feedback documentation. Apply the migration and recategorize the first report after checks.
