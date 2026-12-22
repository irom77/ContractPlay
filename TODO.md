# ContractPlay roadmap

Completed checklist history is in [TODO-archive.md](TODO-archive.md).

Status follows the app-wide plan in [`docs/superpowers/plans/2026-10-25-contractplay-app.md`](docs/superpowers/plans/2026-10-25-contractplay-app.md).

## Current status

Solo and online rubber tables support an optional hand limit and unfinished-rubber scoring. Online hosts can change the limit in Settings with unanimous player approval during a rubber.

Human partners at online tables take turns declaring: the same partner declaring twice in a row for the side triggers a seat swap before the lead. Partners can also swap seats by agreement, between hands or while declaring once dummy is face up.

The core rules, PBN package, and solo client are in place, and the solo app roadmap is complete. MiniBridge is available for solo and multiplayer tables: HCP and a simple contract selection are automatic; multiplayer determines the declaring side by HCP, while solo MiniBridge makes the player’s partnership declare so the player always controls card play. On fresh online MiniBridge hands with one human in each partnership, the stronger HCP partnership alternates by hand number so both humans take the declaring side; ties are reshuffled. MiniBridge single-deal play alternates the dealer between partnerships while keeping the solo player's seat fixed. Beginner through Expert bots are selectable and differ in both bidding and card play: Beginner bids constructively and answers partner; Intermediate competes with overcalls, takeout doubles, and preempts; Advanced balances, reopens, opens light in third and fourth seat, draws trumps, and ruffs; Expert adds Gerber, splinters, Reverse Drury, Lebensohl, and counts winners in the play. SAYC and 2/1 share one agreement layer that reads every auction from the opening bid, with separate responses where the systems differ. Switchable hints suggest a call or card with a reason and explain the meaning of calls, and the bidding box shows what a call means before you confirm it. The Cloudflare deployment serves the web app and online tables together at https://contractplay.niuk.workers.dev; the old GitHub Pages copy is no longer updated. Email sign-in, linked seat recovery, account-gated lobby browsing, personal online hand archives, and the public human player leaderboard with expandable rating history are implemented. Bot benchmark engine, protected benchmark operations, public leaderboard, generated-deal replay, and isolated play against a selected benchmark profile are released: continuous runs are verified on production and the first calibration review is done (2026-11-27).

## Hand records and replays

- [x] Let Expert bots rebid the same deal and optionally play their contract.

- [ ] Review the effect of assistance weights on live rubber results, including late AutoPlay use. Separate bidding from play only when a reliable comparison is available.

Solo PBN board sets against the field shipped on 2026-11-13 (see [TODO-archive.md](TODO-archive.md)). Research: `docs/research/2026-11-13-hand-record-archives.md`; plan: `docs/superpowers/plans/2026-11-13-pbn-board-sets-vs-field.md`. Code: `packages/core/src/field.ts` (comparison), `packages/pbn/src/pbn.ts` (`ScoreTable`, inheritance, `pbnBoardToRecord`), `packages/persistence` (`BoardSet`, `HandRecord`), `apps/client/src/boardSet.ts`, `apps/client/src/table/FieldResult.tsx`, and the board-set flow in `apps/client/src/App.tsx`.

Completed hands can be invalidated by the solo player or by unanimous vote from the online human participants. They remain in review and PBN records carry the `[Invalidated "Yes"]` tag; rubber summaries omit their points.
MiniBridge hands carry a separate `[MiniBridge "Yes"]` tag in PBN exports, including when invalidated.


## Bots

- [ ] Introduce fixed lead and signaling agreements for bots. Use the same agreements to choose leads, give and interpret signals, and answer declarer’s questions in solo and online play.
- [ ] Double-dummy card play for bots (Monte Carlo, GIB-style; solo default since 0.1.53). The bots must not see hidden hands, so the bot deals 20–50 layouts of the unseen cards that fit what it knows (own hand, dummy, cards played, shown-out voids, auction inferences), scores each legal card with `bridge-dds` `SolveBoardPBN`, and plays the best average (tricks, or chance to make/beat the contract). Keep rule-based bidding and opening leads. Needs: `PlayContext` to carry tricks with seats and the auction (`played` is a flat card list today); the solver injected through the core `Solver` interface so `packages/bots` stays platform-neutral (`bridge-dds` is a client-only dependency); solving in a Web Worker with a time budget and a fallback to the rule-based card. Start opt-in (a setting or a level above Expert) for solo only; online bots run in `packages/table` on the Worker, so they wait on the free-plan CPU limit and WASM bundling there. Phased plan (measurement harness, pure-TS double-dummy engine, belief state, PIMC, declared bid meanings): [`docs/superpowers/plans/2026-12-20-stronger-bots.md`](docs/superpowers/plans/2026-12-20-stronger-bots.md). Done: Phases 0–3. These are the harness, the live auction diagnosis, and a pure-TS double-dummy endgame behind `BotConfig.engine: "sim"`, which wins +1.34 IMPs a board over Expert but is not yet offered in the app. Phase 3 added an auction belief state, a sampler and an auction-aware opening lead. The lead is 18% better double-dummy but shows no IMP gain in real play, so it is also `sim`-only. Phase 4 added card play by sampling (PIMC) with WASM DDS in a Web Worker: +3.9 IMPs a board over Expert in play-only matches. Solo's "Expert bots" setting (named "Expert card play" before 0.1.54) defaults to Simulation since 0.1.53, and solo Hints then show the simulated card and how often it makes or beats the contract. Phase 5 (first step, 0.1.54) added declared bid meanings with a conformance check (99.1% of calls fit; no forcing passes) and, for `sim` bots, game and slam decisions by simulation: +0.18 IMPs a board in real play, short of the +0.3 target. 0.1.55 added key-card Blackwood (1430, queen and king asks) for `sim` pairs. Next: more Phase 5 (competitive decisions, Hints from `meaningOf`), real-device latency, and Phase 6 (online tables and the ladder).
- [ ] BEN neural-network engine for solo custom bots, opt-in through a "Bot engine" setting (plan: [`docs/superpowers/plans/2026-11-27-ben-bot-engine.md`](docs/superpowers/plans/2026-11-27-ben-bot-engine.md)). BEN (`lorserker/ben`, GPL-3.0) runs unmodified as a separate HTTP service. The Worker proxies `/api/bots/ben/*` for signed-in accounts (secrets `BEN_API_URL`, `BEN_API_KEY`), and the rule bot takes over whenever BEN is slow, down, or answers an illegal call or card. Follow-ups: BEN at online tables, a BEN benchmark profile, and BEN's call explanations. WBridge5 (closed-source, Windows-only, needs the author's permission) and GIB (proprietary to BBO) were ruled out on 2026-11-27.
- [ ] Decide whether to version the benchmark score transform for close cohorts. Live session margins are about a third of the calibration fixture's (75th percentile 2.4 against 5 cross-IMPs a board), so `cross-imp-per-board-10.5-v1` compresses the rating spread and deviations shrink slowly. Refitting to the live cohort would give a scale of 5.0, but it needs a new transform version, and old ratings would not compare with new ones. Also run a 2/1 cohort, which has not run live yet. Evidence: "Live review" in `docs/benchmark-rating-calibration.md`.

## Online multiplayer

Online tables show each human player’s Hints status to the other players. Suggestions remain private.

- [ ] Let external bots play ContractPlay through a documented API and/or MCP server. Start with a protocol-neutral, authenticated bot identity and explicit table/seat permissions; expose table discovery or creation, joining a seat, receiving only that seat's legal view, submitting validated calls/cards/claims, and observing table updates. Keep action validation and hidden-hand rules in the server/core boundary, with rate limits, disconnect/reconnect behavior, and clear ownership of bot credentials. Define whether MCP wraps the same API or is a separate adapter, then ship a minimal end-to-end bot example and integration guidance.
- [ ] Repeat the two-window check on the deployed address and confirm the Workers free-plan CPU limit holds for bot decisions (if not, the paid Workers plan is the owner's decision).
- [ ] Add basic optional voice and video chat for players at a table.

## Production readiness

- [ ] Add abuse controls for online tables beyond the per-address limits (for example reporting, blocking, rate limits on table actions, and name moderation).
- [ ] Add accessibility review, security controls, observability, backups, and release automation.
