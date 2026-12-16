# Expert replay implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add **Replay with Expert bots** to the post-hand score modal so players can watch all four seats play the same contract and compare results.

**Architecture:** Run a private simulation in the client. Prepare one immutable sequence of positions per viewing and move a cursor through it using the shared table renderer. Keep the live game mounted and authoritative.

**Tech Stack:** React, TypeScript, ContractPlay core and bots, Vitest.

**Spec:** [Player flow](#player-flow) below, based on the supplied hand result at #/mocks/13.

## Global constraints

- Preserve the deal, dealer, vulnerability, auction, declarer and doubling. Start before the opening lead. For the optional rebid added in 0.1.26, preserve only the deal, dealer, vulnerability and bidding style. Show the new auction before preparing any play. Stop on a pass-out and keep MiniBridge on the original path. Compare tricks only on the original path.
- Use ordinary Expert knowledge even when the viewer sees every hand. No changes to scores, ratings, assistance, attempts, history, autosave or server state.
- Use the same experience for solo and revealed online results. Keep **Deal**, **Invalidate hand** and existing replay attempts separate.

## Review focus

- A claim ends the original early. Count the award and play all 52 cards in the simulation.
- Passed-out or unrevealed hands have no replay action.
- Crossing a trick boundary still lets the viewer inspect the winning card.
- Rapid pause and stepping never allow a stale timer to advance play.
- A new online deal immediately takes precedence over preparation or playback.

## Player flow

Place the secondary button beside Close, wrapping below on narrow screens. Open a read-only table in the same orientation with all hands visible. Start paused at card 0 of 52. Show the contract, original declarer tricks and running Expert trick count. **Prev** and **Next** pause and move one card. **Auto-play** changes to **Pause** and advances until the end. Select **Auto-play** again at the end to restart from card 0. **Back to result** restores the original modal at any point.

At the end show both outcomes from declarer's perspective. For the pictured hand, if Expert North takes eleven, show “4♠ by North · Original 10 (=) · Experts 11 (+1) · Declarer took 1 more trick.” Handle equal and fewer tricks symmetrically. Both sides changed players, so this comparison cannot isolate a particular player's mistake or establish optimal play.

## Task 1 — Generate a legal sequence

Create `apps/client/src/expertReplay.ts` and `expertReplay.test.ts` alongside it.

- [x] Write tests for `buildExpertReplay(game: GameState, signal: AbortSignal): Promise<readonly GameState[]>`. Assert 53 positions, identical contract including redouble, correct opening leader, 13 completed tricks and unchanged input. Include a claim, MiniBridge contract selection and a passed-out rejection. Spy on bot calls to verify zero bids and only legal play contexts.
- [x] Run `pnpm exec vitest run apps/client/src/expertReplay.test.ts` and verify the missing export fails.
- [x] Recreate the game from the original deal and apply only the auction or contract choice via core applyAction. Require play phase before starting. Use createBot with Expert skill and partner skill, normal aggression and the table's bidding style where available (otherwise SAYC). Await chooseCard(playContextFor(state, state.currentActor)) and validate each action through applyAction. Stop on cancellation, illegal action or unexpected phase. Yield between tricks so Back remains responsive.
- [x] Repeat the test command and verify success. Commit the generator and tests.

## Task 2 — Watch and compare

Create `apps/client/src/table/ExpertReplay.tsx` and `ExpertReplay.test.tsx`. Reuse `table/TableView.tsx` and style controls in `apps/client/src/styles.css`.

- [x] Test `ExpertReplay({ game, bottomSeat, onBack }: { game: GameState, bottomSeat: Seat, onBack: () => void })` with fake timers. Verify paused start, disabled Prev at zero, one card per step, identical positions after Prev then Next, pause before a tick, stepping during autoplay, stop at 52, disabled Next, working Prev and Auto-play restart at 52.
- [x] Test fourth-card visibility in both directions, exact/made with overtricks/down comparisons including claimed tricks via tricksWonBySide, and Back during preparation or failure.
- [x] Run `pnpm exec vitest run apps/client/src/table/ExpertReplay.test.tsx` and confirm missing component failure.
- [x] Implement the player flow. Render the last completed trick on multiples of four, including 52. Schedule a single timeout per step, 1 second normally and 2 seconds after trick completion. Cancel on pause, step or unmount. Abort pending generation on exit. Show “Preparing Expert replay…” or a recoverable error with Back. Disable live interactions and suppress normal completion effects.
- [x] Repeat the component tests and verify success. Commit the viewer and tests.

## Task 3 — Connect both result modals

Modify `apps/client/src/App.tsx` and `apps/client/src/online/OnlineTable.tsx` with their adjacent tests. Use `online/savedHand.ts` for revealed online deals.

- [x] Add tests for opening and returning to the same scorecard, unchanged history and score, no outbound game commands, and absent buttons for missing contracts or incomplete reveals. Replace the online hand during preparation and playback and assert the viewer disappears.
- [x] Run `pnpm exec vitest run apps/client/src/App.test.tsx apps/client/src/online/OnlineTable.test.tsx` and confirm missing button failures.
- [x] Mount the viewer keyed to the completed hand ID. Use the solo game directly or savedHandFrom(...).game after checking reconstruction succeeded. Keep subscriptions active. Restore focus to the button on Back and discard replay state when the result changes.
- [x] Repeat integration tests. Inspect #/mocks/13 and #/mocks/26 with `pnpm web:dev` at desktop and phone widths. Check wrapping, keyboard access and unobstructed cards.
- [x] Document playback in README.md, update TODO.md, bump the five versions and add the dated player entry in CHANGES.md per AGENTS.md. Refresh README images if their depicted controls change.
- [x] Run `pnpm lint`, `pnpm typecheck` and `pnpm test`. Commit integration and release changes together and push main after checks pass.
