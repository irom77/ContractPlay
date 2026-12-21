# Show games won in the rubber counter

Implemented in 0.1.45 (reporter replied 2026-12-20). Circles kept after a 0.1.46 trial with words. From the enhancement report “Show number of contracts won” (2026-12-20, report `4506a6e2-4c3c-4f9d-bba1-838680194e4d`, version 0.1.40).

## Evidence

The player wants the bottom-left rubber counter to show how many contracts each side has won in the rubber. The screenshot shows an online rubber in its fourth hand. EW is vulnerable because they have won a game, but the counter shows only `NS 0/100` and `EW 0/100`. `apps/client/src/table/GameProgress.tsx` renders only `game.below` for the current game. The core `RubberSummary` already provides `gamesWon` (`packages/core/src/rubber.ts`), so this is a client display gap. The rubber score sheet and vulnerability are the only places that show a won game now.

## Expected behavior and scope

The counter should show games won by each side alongside the current part scores. For example, it could use two pips per side, with filled pips for games won, before the points toward game. This assumes “contracts won” means games won, the unit that decides a rubber. If the reporter meant a count of all made contracts, check that before building it. Change only the shared client counter used in solo and online rubber play. Do not change scoring rules or stored data.

## Implementation and verification

- [x] Extend `GameProgress` to show `summary.gamesWon` for NS and EW in a compact form (for example `NS ●○ 40/100`). Keep the counter as tall as the Hints toggle, and widen it only if necessary.
- [x] Mention games won in the `aria-label` and tooltip, for example “EW has won 1 game; 2 games win the rubber.”
- [x] Add `GameProgress` tests for 0–0, 1–0 and 1–1 games, covering the visible text, label and tooltip.
- [x] Check the counter in solo (`App.tsx`) and online (`OnlineTable.tsx`) at phone and desktop sizes. Confirm the dummy-on-right placement and the online offset still fit.
- [x] Bump the version, add a `CHANGES.md` entry and a `FEEDBACK.md` row, then refresh the README screenshots if the counter appears in them.

Each side's row shows two circles, filled for games won (`NS ●○ 40/100`). The circles are hidden from screen readers, and the label reads out the games won instead. The counter and the Hints switch both widened from 6.8em to 8.4em so that rows don't wrap. Chromium checks covered solo bidding and play at 960×600, and online play at 960×600 and 390×844, including the online phone offset. The README screenshots and sign-in tour images were refreshed.

In 0.1.46 the circles were replaced with words (`NS 1 game 40/100`) because empty circles can read as zeros. The reporter preferred the circles, so 0.1.47 restored the 0.1.45 counter.

0.1.48 fix: the 0.1.45 `nowrap` rule for counter rows also matched the tooltip, a child `span`, so its text overflowed the box. The rule now excludes the tooltip, and a stylesheet test in `GameProgress.test.tsx` covers it.

0.1.49 fix: "EW" is wider than "NS", so EW's circles sat about 2–4px to the right. The side label now has a fixed 1.7em width, which fits "EW", so both rows' circles line up. The stylesheet test covers it.
