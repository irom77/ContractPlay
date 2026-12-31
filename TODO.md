# ContractPlay roadmap

Completed checklist history is in [TODO-archive.md](TODO-archive.md).

Status follows the app-wide plan in [`docs/superpowers/plans/2026-10-25-contractplay-app.md`](docs/superpowers/plans/2026-10-25-contractplay-app.md).

## Current status

Solo and online rubber tables support an optional hand limit and unfinished-rubber scoring. Any seated online player can change the limit in Settings with unanimous player approval during a rubber.

Human partners at online tables keep their seats unless both agree to swap, between hands or while declaring once dummy is face up. From the opening lead, dummy also sees declarer's cards.

The core rules, PBN package, and solo client are in place, and the solo app roadmap is complete. MiniBridge is available for solo and multiplayer tables: HCP and a simple contract selection are automatic; multiplayer determines the declaring side by HCP, while solo MiniBridge makes the player’s partnership declare so the player always controls card play. On fresh online MiniBridge hands with one human in each partnership, the stronger HCP partnership alternates by hand number so both humans take the declaring side; ties are reshuffled. MiniBridge single-deal play alternates the dealer between partnerships while keeping the solo player's seat fixed. Beginner through Expert bots are selectable and differ in both bidding and card play: Beginner bids constructively and answers partner; Intermediate competes with overcalls, takeout doubles, and preempts; Advanced balances, reopens, opens light in third and fourth seat, draws trumps, and ruffs; Expert adds Gerber, splinters, Reverse Drury, Lebensohl, and counts winners in the play. SAYC and 2/1 share one agreement layer that reads every auction from the opening bid, with separate responses where the systems differ. Switchable hints suggest a call or card with a reason and explain the meaning of calls, and the bidding box shows what a call means before you confirm it. The Cloudflare deployment serves the web app and online tables together at https://contractplay.niuk.workers.dev; the old GitHub Pages copy is no longer updated. Email sign-in, linked seat recovery, account-gated lobby browsing, personal online hand archives, and the public human player leaderboard with expandable rating history are implemented. Bot benchmark engine, protected benchmark operations, public leaderboard, generated-deal replay, and isolated play against a selected benchmark profile are released: continuous runs are verified on production and the first calibration review is done (2026-11-27).

## Hand records and replays

Solo PBN board sets against the field shipped on 2026-11-13 (see [TODO-archive.md](TODO-archive.md)). Research: `docs/research/2026-11-13-hand-record-archives.md`; plan: `docs/superpowers/plans/2026-11-13-pbn-board-sets-vs-field.md`. Code: `packages/core/src/field.ts` (comparison), `packages/pbn/src/pbn.ts` (`ScoreTable`, inheritance, `pbnBoardToRecord`), `packages/persistence` (`BoardSet`, `HandRecord`), `apps/client/src/boardSet.ts`, `apps/client/src/table/FieldResult.tsx`, and the board-set flow in `apps/client/src/App.tsx`.

Completed hands can be invalidated by the solo player or by unanimous vote from the online human participants. They remain in review and PBN records carry the `[Invalidated "Yes"]` tag; rubber summaries omit their points.
MiniBridge hands carry a separate `[MiniBridge "Yes"]` tag in PBN exports, including when invalidated.


## Bots

- [ ] Introduce fixed lead and signaling agreements for bots. Use the same agreements to choose leads, give and interpret signals, and answer declarer’s questions in solo and online play.
- [ ] Time solo Expert bots (Simulation) and Hints on a real iPad (tablet first, phones second). If a turn or hint feels slow, reduce the thinking time.
- [ ] Optional: rebuild `checkClaim` on the pure-TS solver. Claims work today.
- [ ] BEN neural-network engine for solo custom bots and online bot seats (plan: [`docs/superpowers/plans/2026-11-27-ben-bot-engine.md`](docs/superpowers/plans/2026-11-27-ben-bot-engine.md)). Built in 0.1.88 (solo) and 0.1.89 (online tables), and switched on for signed-in players in 0.1.90, on the owner's own Ubuntu machine. In a trial on 2026-12-29, BEN 0.9.0.10 beat the solo Expert by 2.3 IMPs a board over 160 boards (95% interval 1.4 to 3.2).
  - [x] Set up on the owner's machine by [Running the BEN service](docs/ben-bot-service.md), and its speed measured (2026-12-31).
  - [x] Tailscale key expiry turned off for that machine, and BEN came back by itself after a restart (2026-12-31).
  - [x] Play an online hand with BEN on a real iPad (2026-12-31: BEN answered all 13 requests, each within 2.2 seconds on its server).
  - [x] Play a solo hand with BEN on a real iPad and on a PC (2026-12-31).
  - [ ] See how BEN does as a person's partner over more hands. The first ten online hands with two BEN partners (2026-12-31) ran without a missed turn. One questionable call: it passed partner's 1NT with ♠J952 ♥9732 ♦T9875 and no clubs, where Stayman was likely better.
  - [x] BEN benchmark profile and a cohort with BEN, Kim, Bea and Sam (0.1.92).
  - [ ] Owner: run the BEN cohort for 36 sessions (three full partner rotations), then compare the ratings.
  - Follow-ups: BEN's call explanations. WBridge5 (closed-source, Windows-only, needs the author's permission) and GIB (proprietary to BBO) were ruled out on 2026-11-27.
- [ ] AutoPlay's third-hand play in defence let a notrump game through (online hand PM96TC-127, 2026-12-31, 3NT by West). North cashed ♥A and ♥K and led the ♥9 (dummy, East, was out of hearts); South, left with ♥Q-T-8, played the ♥8, so declarer's bare ♥J won and 3NT made 11 tricks. The ♥Q, then ♥T and ♥8, was one down. Reproduce it in a test, then fix it.
- [ ] Decide whether to version the benchmark score transform for close cohorts. Live session margins are about a third of the calibration fixture's (75th percentile 2.4 against 5 cross-IMPs a board), so `cross-imp-per-board-10.5-v1` compresses the rating spread and deviations shrink slowly. Refitting to the live cohort would give a scale of 5.0, but it needs a new transform version, and old ratings would not compare with new ones. Also run a 2/1 cohort, which has not run live yet. Evidence: "Live review" in `docs/benchmark-rating-calibration.md`.
- [ ] Low priority: with Simulation off in 2/1, opener can pass the forcing 1NT response (1♥ or 1♠ – 1NT) with 18 points, in bots and hints. The Simulation engine already bids on.
- [ ] Low priority: opener can pass partner's forcing cue bid after a contested 1NT. Seen once in about 15,000 deals per setting, with 1NT (2♠) 2NT – 3♣ – 3♠, where opener passed 3♠ holding ♠763 ♥AKQ6 ♦QJ52 ♣A5.

## Online multiplayer

Online tables show each human player’s Hints status to the other players. Suggestions remain private.

- [ ] Let external bots play ContractPlay through a documented API and/or MCP server. Start with a protocol-neutral, authenticated bot identity and explicit table/seat permissions; expose table discovery or creation, joining a seat, receiving only that seat's legal view, submitting validated calls/cards/claims, and observing table updates. Keep action validation and hidden-hand rules in the server/core boundary, with rate limits, disconnect/reconnect behavior, and clear ownership of bot credentials. Define whether MCP wraps the same API or is a separate adapter, then ship a minimal end-to-end bot example and integration guidance.
- [ ] Repeat the two-window check on the deployed address and confirm the Workers free-plan CPU limit holds for bot decisions (live on 2026-12-22 with 0.1.66: mostly 0–7 ms a turn, 12–32 ms for a table's first bid and first last-trick decisions, none failed; many busy tables untested; see `docs/bot-strength-baseline.md`, Phase 6. If it does not hold, the paid Workers plan is the owner's decision).
- [ ] Finish voice chat for players at a table. Voice is live for admins, with usage warnings and a cap at Cloudflare's free allowance. The owner played with it on the live site on 2026-12-25 and the sound was perfect. Next: finish the tests below, then open voice to everyone. Plan and mockups: [`docs/superpowers/plans/2026-12-25-table-voice-video.md`](docs/superpowers/plans/2026-12-25-table-voice-video.md).
  - After each iPad test, check that both players can hear each other, whether the call came back by itself or needed a tap, and that the card game carried on.
  - [ ] iPad: switch to another app for 10 seconds, then for over a minute.
  - [ ] iPad: rotate the screen.
  - [ ] iPad: lock, then unlock.
  - [ ] iPad: use Siri, and take a FaceTime call.
  - [ ] iPad: turn Wi-Fi off for 10 seconds, then back on.
  - [ ] Check that a usage warning email reaches the admins.
  - [x] Compare ContractPlay's usage estimate with Cloudflare's count (2026-12-25): 24.8 MB estimated, 18.7 MB counted. The estimate is about a third too high, which is the safe side.
  - [ ] When the tests pass, open voice to everyone: delete the live `CALLS_FOR` secret, which limits calls to admins.
- [ ] On hold (owner, 2026-12-29): add optional video chat at the seats. Start with a call on four devices to see whether an iPad copes with four videos. Phases 2 and 3 of the [voice and video plan](docs/superpowers/plans/2026-12-25-table-voice-video.md).

## Production readiness

- [ ] Add abuse controls for online tables beyond the per-address limits (for example reporting, blocking, rate limits on table actions, and name moderation).
- [ ] Add accessibility review, security controls, observability, backups, and release automation.
