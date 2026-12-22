# Stronger ContractPlay bots: bidding, card play, measurement

**Status (2026-12-22): completed.** Phases 0–6 are built and live (0.1.67). The unfinished follow-ups are in the "Bots" section of [`TODO.md`](../../../TODO.md): timing on a real iPad and rebuilding `checkClaim` on the solver. Server load with many busy tables is under "Online multiplayer" there.

## Context

The bots are rule stacks: Beginner → Intermediate → Advanced → Expert, each falling through to the level below, with a token-based agreement layer (`system.ts`) and trait dials (`traits.ts`) on top. The live Glicko-2 ladder shows Advanced and Expert overlap within noise (`docs/benchmark-rating-calibration.md`, "Live review"). Both tables reached the same contract on 84% of boards, so the bots' real weakness is probably card play, not bidding. The goal is a measurably stronger opt-in engine that does not regress latency, determinism, hidden-information safety, or the Worker CPU budget. TODO.md already lists "Double-dummy card play for bots (GIB-style)" and the BEN engine; this plan covers the first and shares infrastructure with the second.

The first implementation step copies this plan to `docs/superpowers/plans/2026-12-20-stronger-bots.md` and links it from the TODO "Bots" section (CLAUDE.md rule).

---

## 1. Codebase audit (weaknesses found)

### Information the bots receive
- **`PlayContext.played` is a flat card list without seats** (`packages/core/src/game.ts:334`, type in `packages/core/src/bots.ts`). A bot cannot tell who showed out of a suit, who won which trick, or what partner signalled. Constrained sampling, count, and signals all need this. **This is the biggest blocker for anything better.**
- `PlayContext` has no contract level or doubled state, dealer, or vulnerability. A bot cannot know how many tricks it needs, so it cannot play to make or beat the contract. (BEN plan Task 1 adds dealer, vulnerability and `BoardContext` but not the level or trick history.)

### Card play (`packages/bots/src/play.ts`, `player.ts`)
- The bots choose cards with no lookahead. The first heuristic that matches wins: `traitCard` → `expertCard` → `advancedCard` → Intermediate → Beginner.
- `advancedCard` (play.ts:61-66) draws trumps with the highest trump whenever "ours > outstanding". It ignores ruffs in the short hand, entries, and trump control.
- `expertCard` (play.ts:123-127) cashes every master from the longest suit greedily. This blocks suits and spends entries. Declarer never finesses, ducks, holds up, or plans an endplay or squeeze.
- Discards (play.ts:137-140) throw the lowest non-master from the longest suit. They can unguard honours and do not watch dummy's long suit.
- Intermediate follows "win as cheaply as possible, else play the lowest card" (player.ts:~2379), with no idea of second-hand or third-hand intent beyond traits.
- **Opening leads** ignore the auction. Against a suit contract `ExpertBot.chooseCard` (player.ts:3657-3666) tries the top of a sequence, then 4th best, then the lowest card, and leads an ace it holds in that suit. Against NT it falls through to the Intermediate sequence or 4th-best logic over the whole hand. `trialLead` (`leadTrial.ts`) reads partner's suit but is experimental and only used by scripts.
- `checkClaim` (`claim.ts`) is a correct bitmask double-dummy search with equivalent-card pruning. It has no transposition table and returns only a yes/no verdict, and it takes the full `GameState`. **It is the right base for a pure-TS solver**, but bot play must never call it with hidden hands.

### Bidding (`player.ts` 3.7k lines, `system.ts`, `inference.ts`, `hints.ts`)
- **A bid's meaning is written in three places that can drift apart:** the class rules in `player.ts` (sequence pattern matching such as `twoOverOneSideMajorFit`), `shownBy` (`inference.ts:189`), and the prose in `explainBid` (`hints.ts:61`). Nothing checks that a bot's hand matches what its bid claims.
- `shownBy` records only **minimum** HCP and **minimum** lengths. It has no maximums and no denials: Stayman 2♦ denying a major, a limit raise capping strength, or a 1NT response denying a 4-card major. `knownValues` (inference.ts:404) therefore adds the partner's *minimum* to its own strength and underbids games and slams. A sampler cannot use these beliefs as they stand.
- `createBot` (player.ts:3684) runs a layered override pipeline: `agreed` → class rule → `corrected` / `continued` / `forcedContinuation` / `values` → `adjustCall`. Forcing status is never declared; only the `forcedContinuation` fallback keeps the bot from passing a forcing bid.
- Blackwood is plain 4-ace (`inference.ts:369`), not RKCB, and has no check for the trump queen.

### Measurement (`apps/server/src/benchmark-double-dummy.ts`, `scripts/`)
- The DD diagnostics already exist: `auctionGap`, `declarerShortfall`, `defenseExcess` in `diagnosticOutcome`. Admins compute them by hand with `apps/client/scripts/analyze-benchmark.mjs`. Two problems:
  - `auctionGap` is `|score − par|`, so it mixes overbidding with underbidding.
  - `recordAnalysis` gives the same gap to all four seats, so it cannot blame bidding loss on one profile when profiles are mixed at a table.
- The offline scripts `scripts/review-play.mjs` (per-card DD loss, using `AnalysePlayPBN`), `audit-bots.mjs` and `lead-sample.mjs` exist but give no single repeatable baseline.
- Live ladder margins are small: 1 IMP a board ≈ 38 rating points, and Advanced and Expert sit within one deviation. **The ladder is too slow and noisy to be the acceptance gate**, so it should only confirm results found offline.
- Bots are deterministic today. Snapshot tests (`traits.regression.test.ts.snap`) and expert replays depend on that, so any sampling must be seeded.

---

## 2. Recommended phase plan (re-ordered)

**Changes from the proposed order, and why:**
1. **Phase 0 (new): information plumbing.** PIMC, show-out inference and making the contract are all impossible until `PlayContext` carries tricks with seats and the contract. It is cheap and unblocks everything else.
2. **The endgame solver and PIMC share one engine.** An "exact endgame" for a bot with hidden cards is only exact if it **enumerates every remaining layout** of the unseen cards. That is PIMC with full enumeration instead of sampling. Build one TS DD engine plus a layout generator, enumerate late in the hand, and sample earlier.
3. **A read-only belief state comes before PIMC, and well before any bidding rewrite.** PIMC without auction constraints is weak. A belief extractor that adds ranges and denials to `shownBy` is enough for sampling, and the bidding rules do not need to change first.
4. **The bidding rewrite becomes incremental.** Each bid gets a declared meaning, and a conformance test checks the bidder's hand against it. Phase 1 data decides which categories of loss to fix first. Replacing 3.7k lines all at once would throw away tested behaviour and the snapshot baselines.
5. **The board suite grows from 100–200 to 1000+ boards for IMP decisions.** Per-card DD loss converges quickly on 200 boards. An IMP difference of about 0.5 a board needs roughly 500–1000 paired boards for a 95% interval. Both sizes are kept: a quick DD suite and a full match suite.

### Phase 0: Plumbing for the bots' view of the hand (small, ships alone)

**Status (2026-12-20): done**, except the engine setting. `PlayContext` now carries `tricks`, `contract`, `dealer` and `vulnerability`, filled by `playContextFor` and the online client's `publicPlayContext`. Seeded randomness is in `packages/bots/src/random.ts` (`seededRandom`, `contextSeed`). The hidden-information guard is a `playContextFor` test in `packages/core/src/game.test.ts`: swapping cards between hands the player cannot see leaves the context unchanged at every play of a hand. `BotEngine` is deferred to Phase 2, when the first `sim` code exists, so the config never offers an engine that does nothing.
- **Core** (`packages/core/src/bots.ts`, `game.ts`): add the following to `PlayContext`:
  - `tricks: readonly (readonly { seat: Seat; card: Card }[])[]` for completed tricks, with `played` kept as a derived field for compatibility;
  - `contract?: Contract` (level and doubled state);
  - `dealer?: Seat`;
  - `vulnerability?: Vulnerability`.

  Align with BEN plan Task 1 (`BoardContext`, core `isLegalCall`) so both plans add the same fields. Update `docs/superpowers/plans/2026-11-27-ben-bot-engine.md` to say so.
- **Bots** (`packages/bots/src/random.ts`): add a seeded RNG (the same LCG as `lead-sample.mjs`). The seed is a hash of the visible context: own hand, auction, tricks and seat. Replays, snapshots and the benchmark then repeat exactly.
- **Engine selection:** extend the BEN plan's `BotEngine` to `"rules" | "sim" | "ben"` on `BotConfig`. `createBot` routes to the new engine only when asked, so Beginner to Expert stay as they are.
- **Test:** a hidden-information guard. The sim engine's entry point takes only `PlayContext`, and a test checks that swapping hidden cards between the unseen hands of an identical context never changes the choice.

### Phase 1: Baseline and diagnostics harness (offline, Node)

**Status (2026-12-21): done.** `scripts/bot-bench.mjs` (full, play-only and bid-only matches with per-card and auction diagnosis), `scripts/lib/dds.mjs`, and the tested diagnosis in `packages/benchmark/src/diagnostics.ts` (`auctionDiagnosis`, `cardLosses`, `playPhase`). Results are in [`docs/bot-strength-baseline.md`](../../bot-strength-baseline.md). All of Expert's +1.94 IMP/board margin over Advanced comes from card play, so the phase order stands. The live ladder moved to the same diagnosis in 0.1.51 (migration `0014`, metric version `dd-metrics-v2`, and `POST /api/admin/benchmarks/jobs/{jobId}/double-dummy` to rebuild older jobs from stored baselines). It also adds a `bad-double` category for a defender's double of a contract that makes.
- `scripts/bot-bench.mjs` combines the logic of `review-play.mjs` and `audit-bots.mjs`, and uses the Node `bridge-dds` loader hook already in `review-play.mjs`. Its inputs:
  - **DD suite:** 200 seeded generated deals plus the existing PBN fixtures. For each card, it records the DD trick loss by phase (lead, tricks 2–7, tricks 8–13) and by role (declarer or defender), plus how often each loss happens.
  - **Match suite:** 1000 seeded deals played as a duplicate match. The candidate sits NS at table 1 and EW at table 2, against the baseline. It scores in IMPs (reuse the IMP table in `apps/server/src/benchmark-scoring.ts` or core `field.ts`) and reports a bootstrap 95% interval.
  - **Isolation modes:** *play-only*, where both tables take the auction from the baseline and only card play differs, and *bid-only*, where both tables play with the same card engine (DD play via `AnalysePlayPBN`/`CalcDDTable` result). These separate bidding loss from play loss.
- **Bidding-loss breakdown** for each partnership, not each seat, using DD tricks for the contract reached:
  - categories: missed game, missed slam, overbid (DD down), wrong strain (a better DD score at the same level or lower), missed penalty or sacrifice against par, wrong-side declarer;
  - each with its signed point loss against `DealerPar`.
- Fix `diagnosticOutcome` and `recordAnalysis` (`benchmark-double-dummy.ts`) so the live ladder uses the same breakdown: a signed gap, given to the partnership. This needs a new metric version in the `benchmark_dd_metrics` migration.
- **Output:** JSON with a stable schema, plus `docs/bot-strength-baseline.md` holding the Expert, Advanced, SAYC and 2/1 numbers. **Phase 1 data decides whether Phase 4 (play) or Phase 5 (bidding) comes next.**

### Phase 2: Pure-TS double-dummy engine and endgame enumeration

**Status (2026-12-21): done, except rebuilding `checkClaim` on the solver (deferred; it works today).** What landed, and how it differs from the sketch below:
- **Solver** (`packages/bots/src/dd/solver.ts`): `solveTricks(position, options)` and `scoreMoves(position, options)`.
  - Positions use bitmask hands; a move is encoded `rank*4+suit`.
  - The search is alpha-beta on yes/no "can North–South take *n* tricks" questions, and an exact count searches up or down from a guess.
  - It uses a Zobrist transposition table at trick boundaries, plays one card per run of equivalent cards (merged across cards already gone), and gives each ply its own trick slots.
  - `maxNodes` caps the work so results do not depend on the device. Past the cap the solver answers `undefined` and the caller falls back to the rules.
- **Correctness gate** (`scripts/dd-check.mjs`, seed 20261221): every legal card in 2000 random positions with 1–8 tricks left (6213 cards) matched `bridge-dds` `SolveBoardPBN`, plus a sample with 9–13 tricks left. CI checks 60 of those positions against stored DDS answers (`dd/dds-fixture.ts`).
- **Speed** (Node, one core, mean per position): 0.8 ms with 1–4 tricks left, 2.5 ms with 5–6, 38 ms with 7–8, and seconds for full hands (DDS takes about 10 ms). **The TS solver is an endgame engine.** Phase 4 PIMC early in the hand needs WASM DDS in the browser, and the Worker can afford only endgames.
- **Layouts** (`dd/layouts.ts`): `hiddenFacts(context)` takes only what the bot can see (unseen cards, hand sizes, show-out voids). `hiddenLayouts` lists every split when there are at most `max`, and otherwise samples them with a seeded generator.
- **Endgame** (`dd/endgame.ts`): with at most 5 tricks left and at most 300 layouts, the `sim` engine plays the card that makes or beats the contract on the most layouts, then the card with the most tricks on average; remaining ties keep the rules card. It shares one budget of 1.5 million nodes across layouts.
- **Engine switch:** `BotConfig.engine: "rules" | "sim"` (core `BotEngine`). `createBot` asks the endgame only when the engine is `sim`. Nothing in the app sets it yet.
- **Results** (1000 boards; details in "Phase 2: endgame engine" in `docs/bot-strength-baseline.md`):
  - Expert + sim beats Expert by +1.34 IMPs a board [+1.16, +1.52]. Advanced + sim beats Advanced by +3.29.
  - Expert's loss in tricks 8–13 falls from 0.47 to 0.24 as declarer and from 0.42 to 0.23 on defence. That misses the 80% target below, partly because trick 8 is outside the engine.
  - Tricks 1–7 do not change, which meets the "no change before trick 9" gate.
  - The solver averages 0.8 ms with 4 or fewer tricks left; its p95 was not measured separately. With the machine loaded, sim cards took p95 31 ms, p99 255 ms and at worst 2.6 s, so measure the time on real devices before exposing the engine.

The original sketch:
- New module `packages/bots/src/dd/`, platform-neutral and with no WASM, built from the `claim.ts` kernel:
  ```ts
  type Position = { hands: Uint16Array /*16 = seat*4+suit rank masks*/; trump: -1|0|1|2|3;
                    leader: number; trick: readonly { seat: number; card: number }[] };
  function solve(pos: Position, opts: { maxNodes: number }): number | "budget";       // max tricks for side to move
  function scoreMoves(pos: Position, opts): ReadonlyMap<number /*card*/, number> | "budget";
  ```
  - Transposition table: a Zobrist hash of the remaining cards and the leader at trick boundaries, stored in a `Uint32Array` with bounds.
  - Null-window search (MTD(f)-style) around a quick-tricks estimate.
  - Move ordering: winners first, then low cards in the trick, then equivalent-rank pruning (already in `claim.ts`).
  - `checkClaim` is then rebuilt on `solve` and keeps its public API.
- **Layouts** (`packages/bots/src/dd/layouts.ts`): `layouts(context, belief?, { max, rng })` lists or samples splits of the unseen cards that are consistent with known voids (from Phase 0 `tricks`) and hand sizes. It enumerates exhaustively when the count is ≤ `max`.
- **Endgame play for the `sim` engine:** when the enumerated layouts × the solve cost fit the budget (about ≤4–5 tricks left), choose the card with the best chance of making or beating the contract, and break ties by expected tricks. Otherwise fall back to the rules.
- **Correctness gate:** `solve` matches `bridge-dds` trick for trick on 2000 random positions, from full deals down to endgames. The check runs as a script, not in CI, because the client owns `bridge-dds`. A small fixed fixture with DDS answers goes into `dd.test.ts` for CI.

### Phase 3: Belief state (read-only) and opening-lead hardening

**Status (2026-12-21): done, but the new lead stays behind the `sim` engine.** It misses the shipping gate: real play shows no IMP gain that excludes zero. Rules Expert and Hints keep their old lead. What landed, and how it differs from the sketch below:
- **Belief** (`packages/bots/src/belief.ts`):
  - `auctionBounds(auction, seat, style)` returns one bound per rule. Each bound is a range of points or suit lengths, such as `open-1N` 15–17 balanced, `respond-raise` at most 10, `silent-defender` at most 16, or `pass-before-opening` at most 12.
  - `beliefFrom(context, style)` intersects those bounds for each hidden seat. It adds the cards each hand has played and the suits it has shown out of, and clips the result to the 40 points and 13 cards per suit left in the deck. The player's own hand and any hand on view are exact.
  - The minimums from `shownBy` are too tight: about 15% of bot hands fall below them. The belief relaxes them to the margins bot auctions keep and leaves `shownBy`, and so the bidding, unchanged.
  - Conformance check: across 3000 Expert auctions, every rule holds for at least 97% of the hands it applies to. `belief.test.ts` asserts that under 2% of bounds miss overall.
- **Sampler** (`sampleLayouts`): rejection sampling of seeded random deals that respect hand sizes, voids and the belief. When fewer than half of the requested layouts fit, it widens the ranges in steps and reports how far (`loosened`), so it always returns layouts the play allows. The strict step gets 70% of the tries.
  - Measured on 1500 bot auctions with 64 layouts and 20,000 tries: 2.7% of leads needed widening (target under 5%), at about 5 ms per lead. The sketch's two-step dealer (lengths first, then ranks) was not needed.
- **Leads** (`packages/bots/src/lead.ts`):
  - `readLeadAuction` finds the suits partner, declarer and dummy bid naturally, a double of an artificial bid that asks for a lead, and a preference auction that calls for a trump lead.
  - `leadOutlook` samples 64 layouts that fit the belief. It gives partner's expected length and points in each suit, and the declaring side's expected length.
  - `leadChoice` scores each suit as a weighted sum of `leadFeatures`, then `cardToLead` picks the card by standard leads: top of a sequence or of touching honours, the inner sequence card against notrump, fourth best, and never underleading an ace against a suit contract.
  - The weights (`LEAD_WEIGHTS`) come from a ridge fit to the double-dummy tricks each lead gave away on about 24,000 Expert auctions (`scripts/lead-bench.mjs --cache`). Hand-tuned weights overfit the boards they were tuned on.
- **Engine switch:** `createBot` uses the new lead only when `engine` is `sim`. The `explainPlay` reasons for these leads ("Lead partner's suit." and so on) wait until the lead reaches the Hints.
- **Results** (details in "Phase 3: opening leads" in `docs/bot-strength-baseline.md`):
  - Double-dummy lead loss on 4000 boards the weights never saw (seed 20261222): 0.299 → 0.244 tricks a lead (−18%; difference CI [−0.072, −0.039]). The 20% target is just missed: suit contracts improve 21% and notrump 15%.
  - In real play over 4000 boards (Expert against Expert, only the opening lead differs), the defenders' lead loss falls 18% (0.310 → 0.253). But they give most of it back in the following tricks: all defensive play together improves by only 0.02 tricks a hand, and the IMP gain is +0.04 a board [about −0.05, +0.13]. The gate's "interval excludes negative" is not met, so the lead is not shipped to Expert.
  - A simulated lead (DDS on 32 sampled layouts, best average) lost 0.285 tricks on 600 boards. The old rules lost 0.307 and the fitted lead 0.255. **Sampling alone is worse than the fitted rules.** Phase 4 should use the rules choice as a prior rather than replace it whenever the samples disagree.
- **Not done:** the auction belief has no denials beyond 1m openings (no five-card major) and 1NT responses to 1m (no four-card major). Inferences from the defenders' own signals wait for the signalling agreements in TODO.md.

The original sketch:
- `packages/bots/src/belief.ts`:
  ```ts
  type Range = readonly [min: number, max: number];
  type SeatBelief = Readonly<{ hcp: Range; len: Readonly<Record<Suit, Range>>; holds: readonly Card[]; lacks: readonly Card[] }>;
  type Belief = Readonly<Record<Seat, SeatBelief>>;
  function beliefFrom(context: PlayContext, style: Style): Belief; // auction + play
  ```
  - The auction part extends `shownBy` with maximums and denials. Each opening, response and rebid category in `inference.ts` gets an upper bound. Play inferences come from show-outs (`lacks`) and from cards that are known to be played.
- **Sampler** (`layouts.ts`): dealing under constraints in two steps. First assign suit lengths inside the ranges, then fill ranks with rejection on HCP, then weight samples that break soft constraints (such as an off-system call) instead of rejecting them. When too many samples are rejected, the sampler loosens constraints step by step so it always returns something.
- **Leads:** add `chooseLead(context, belief)` to `play.ts` and replace the Expert lead in `player.ts:3657`:
  - Against NT: lead the 4th best of the longest and strongest suit. Lead the top of a sequence that has 3 or more cards (KQJ, QJT, KQT); the top of an interior sequence is planned.
  - Lead partner's bid suit (promote `trialLead`).
  - Against suit contracts: avoid leading away from an AQ tenace or an unsupported ace. Lead a singleton when holding a trump entry (the existing rule). Lead a trump after an auction that shows a 2-suiter with a preference.

  The `sim` engine can later check the heuristic against 50–100 sampled layouts with `solve`. It overrides the heuristic only when the gain in DD defensive tricks is ≥ 0.15.
- **Rules levels:** the lead heuristics can ship to Expert as a rules improvement, with a version bump, a CHANGES entry and an `explainPlay` reason for each lead.

### Phase 4: PIMC card play (`sim` engine)
**Status (2026-12-21): done. Offered in solo as "Expert card play: Simulation (stronger)" in 0.1.52, and the default since 0.1.53, with simulated Hints.**
- **Interface:** `DoubleDummySolver.scoreCards(positions)` in `core/bots.ts`. Each `DoubleDummyPosition` holds every seat's remaining cards, the trump, the leader and the trick in progress. The answer is each legal card's tricks for the side to play, keyed by `cardId`, or undefined for a position it could not solve. The solver is passed to `createBot(config, { doubleDummy, pimc })`, so `BotConfig` stays plain data.
- **Implementations:**
  - `tsDoubleDummy` (pure TS, with a node budget), for tests and for the Worker later;
  - `ddsSolver` in `scripts/lib/dds.mjs` (Node WASM, for benchmarks);
  - `browserDoubleDummy` in `apps/client/src/botSolver.ts`: WASM DDS in its own Web Worker, with a 1.2 s budget per card.
- **Decision** (`pimc.ts`):
  - Only after the opening lead, and only when the legal cards play differently (`distinctCards` groups cards whose in-between ranks are the player's own or gone).
  - It samples 20 layouts with `sampleLayouts`, seeded by `contextSeed`.
  - A card's value is mean tricks plus 2 × its share of layouts that make or beat the contract.
  - The rules card stands unless another is worth more than 0.1 above it for declarer, or 0.25 for a defender. That is the plan's guard against strategy fusion and against defenders playing as if they could see partner's cards.
  - The endgame enumeration (Phase 2) still takes over with 5 tricks or fewer.
  - With fewer than half the layouts solved, or a solver error, the rules card is played.
- **Results** (details in "Phase 4" in `docs/bot-strength-baseline.md`):
  - Play-only matches against Expert: SAYC +3.94 IMPs a board [+3.66, +4.22] on 1000 boards, and 2/1 +4.00 [+3.62, +4.38] on 500.
  - Tricks given away against double dummy: declarer 1.81 → 0.67 (−63%), defence 1.37 → 0.96 (−30%).
  - Node timing under heavy load: p95 0.3 s and p99 1.2 s per card.
  - All acceptance rows pass. Latency still needs measuring on a real iPad (the app is tablet first; phones come second).
- **In the app:** a solo setting, "Expert card play", with Rules or Simulation (stronger). It applies to bots at Expert skill only (custom Expert bots and Expert characters), and benchmark practice always uses rules. Online tables and the benchmark ladder still use rules (Phase 6).
- **Hints (0.1.53):** `suggestPlay(context, { doubleDummy, style })` follows the `sim` engine.
  - At the opening lead it gives the auction-reading lead and its reason.
  - With 5 tricks or fewer it gives the endgame card, saying how often it makes the contract "on N of M possible layouts".
  - Otherwise it gives the PIMC card, saying "Makes (Beats) the contract on N of 20 likely layouts of the unseen cards". When the rules card stands, its rules reason comes first.
  - The solo setting is stored as `expertPlay`, so setups saved in 0.1.52 with `botEngine: "rules"` move to the new default.
- **Not done:**
  - There is no 50-layout mode when time allows.
  - Online hints still use the rules.
  - Expert's bidding is unchanged.

The original sketch:
- Inject a solver through core so `packages/bots` stays platform-neutral. It sits next to the existing `Solver` in `core/bots.ts`:
  ```ts
  interface DoubleDummySolver {
    // tricks for each candidate card, per layout; may stop early at deadline
    scoreLayouts(layouts: readonly FullDeal[], toPlay: PlayState, deadline: number): Promise<readonly (readonly number[])[]>;
  }
  ```
  - Implementations: the TS engine from Phase 2 (default, and the only one available in the Worker), and WASM DDS `SolveBoardPBN` in the client Web Worker (`apps/client/src/doubleDummy.worker.ts` already loads `bridge-dds`).
- **Decision:** sample N layouts (N = 20, rising to 50 when time allows) from the belief state. Choose the card with the highest chance of making or beating the contract (rubber and IMPs), then the highest expected tricks. Ties go to the card the rule bot would choose, so play stays natural and hints stay explainable.
- **Known flaws of PIMC to handle:**
  - Strategy fusion: the bot assumes it would always guess right later. Apply a small bonus to the rules engine's choice, and use exhaustive enumeration once layouts are few.
  - Defenders "know" partner's cards: give defenders a lower confidence threshold before departing from the rules card.
- **Budget:** spend at most a set amount of time or nodes on each turn. When it runs out, play the rules card, so a turn never stalls.
- The `explainPlay` reason for the sim engine: "Makes the contract on 17 of 20 likely layouts."

### Phase 5: Bidding with declared meanings (incremental)

**Status (2026-12-22): done.** Timing on a real iPad moved to `TODO.md`. What landed, and how it differs from the sketch below:
- **Meanings** (`packages/bots/src/meaning.ts`, `reading.ts`):
  - `meaningOf(auction, index, style)` gives a call's `BidMeaning`: the points and suit lengths the caller has shown by then (the belief's `auctionBounds`, so bidding, sampling and the check share one reading), its forcing status (`none`, `oneRound`, `game`) and whether it is artificial.
  - `readCall` classifies forcing calls: 2♣ openings and positive responses, Stayman and transfers, new suits by an unpassed responder, two over one (game in 2/1), jump shifts, reverses, cue-bids of the opponents' suit, negative doubles, the fourth suit, a new minor after 1NT, Blackwood and the king ask. It marks transfer completions, Stayman's 2♦, the fourth suit, the new minor and ace and king answers artificial, so they show no length.
  - `forcedToBid(auction, seat)` says when a pass would break a force: partner's forcing call with the next opponent passing, or a game force below game with the opponents silent.
  - The belief gained maximums for limited calls: limit raises, responder's pass, preference, rebid and invitation after a one-level response, opener's jump rebids and 2NT, opener declining an invitation, and raises of weak twos. Strong takeout doubles and 2♣ openings on playing strength widen their ranges.
  - `explainBid` takes forcing status and point limits from it since 0.1.60 (below).
- **Conformance** (`scripts/bid-conformance.mjs`, 10,000 seeded deals per style, four Expert `sim` bots):
  - 99.1% of calls lie inside the ranges they show (SAYC 817 and 2/1 828 of about 92,000 calls are outside), meeting the 99% target. Rules Expert is also at 99.1%.
  - Forcing passes: 0 with the `sim` engine. Rules Expert passes 3 game forces in 10,000 deals; its bidding is unchanged.
  - `meaning.test.ts` checks 300 deals in CI.
- **Bidding fixes, `sim` engine only** (`createBot`):
  - `keepBidding` replaces a forcing pass with game in a known fit, notrump or the cheapest natural call.
  - `strongPass` acts with a strong hand the rules pass: 17+ over a one-level opening (1NT, a suit or a double), and opener with 18+ over partner's 1NT response.
  - Together these change about 2 boards in 1000 (−0.01 IMPs a board), so they are correctness fixes, not a gain.
- **Game and slam by simulation** (`simBid.ts`, `sim` engine with a solver):
  - When the rules would pass partner's part-score, the bot deals 20 layouts of the other three hands that fit the auction, solves each double dummy in partner's contract and in game (and 3NT over a minor), and bids game when it gains more than 0.5 IMPs a board on average (scored non-vulnerable until 0.1.63). Over partner's game it compares small slam the same way.
  - `DoubleDummySolver.scoreCards(positions, { best: true })` asks DDS for the best card only, about 3× faster on full deals.
  - It does not stop short of a game the rules bid. On 1200 auctions that branch predicted +2.0 IMPs a decision but lost 1.3: those games made 94% of the time. Raising, it predicted +1.9 and gained 1.1.
- **Results** (details in "Phase 5" in `docs/bot-strength-baseline.md`):
  - Bid-only, Expert + sim vs Expert: SAYC +0.11 [−0.05, +0.27] and +0.19 [+0.03, +0.36] on two seeds of 1000 boards; 2/1 +0.13 [−0.04, +0.29]. Missed games fall about 28% and missed slams 10%; overbids rise. That misses the +0.3 gate.
  - In real play (both sides Expert + sim, only the candidate bidding by simulation; `--bid-sim candidate --skip-equal`): +0.16 [−0.02, +0.33] and +0.21 [+0.05, +0.38] on the same two seeds, about +0.18 a board pooled [+0.06, +0.30]. About 11% of boards differ. The gain is real but below the gate, and ships with the `sim` engine (solo's Simulation).
  - Time: about 20 ms a full-deal solve in Node, so 0.4–0.8 s a decision (20 or 40 solves). The browser solver's 1.2 s budget applies.
- **Key-card Blackwood (0.1.55, 2026-12-22):** `keycard.ts`, for `sim` Expert pairs (`BotConfig.keyCards` overrides it).
  - 1430 replies, a queen ask, and a king ask when a major is agreed. The layer settles every call after 4NT until an opponent bids, and simulation no longer raises the asker's sign-off.
  - `askTrump` reads the agreed suit from the public auction: opener's major after Jacoby 2NT or a splinter, and no suit (a quantitative 4NT) after Stayman or a transfer.
  - A slam found by simulation asks first when every reply is safe and the hand has no void.
  - Hints and call explanations follow it. Rules bots and weaker partners keep plain Blackwood; online Expert bots joined in 0.1.66 and the ladder in 0.1.67.
  - About +2.5 IMPs per contract changed (+416 over 480,000 deals), but 4NT is so rare that this is about 0.001 IMPs a board, or 0.003 with simulated bidding.
- **Competitive decisions by simulation (0.1.56, 2026-12-22):** `contested.ts`, for `sim` Experts with a solver, when the opponents hold the last contract and our side has acted.
  - It keeps only layouts on which the bidding rules would have made every call the other three players made (about 3% of those dealt; at most 1200 are dealt). With ranges alone, a predicted +3.4 IMPs came out as +1.6; with the replay, +3.2 came out as +2.7 (scored non-vulnerable).
  - After each candidate call the rules finish the auction on each layout, so partner's reading of a double is simulated. The final contracts are solved double dummy. Another call must gain more than 1 IMP on average, on at least 10 layouts.
  - Candidates: a pass unless forced; a double only in the pass-out seat and never of a cue-bid; a bid only in an eight-card fit, a six-card suit or notrump with stoppers, at most at the five level, and only when the hand fits what the call shows (`meaningOf`).
  - `chooseBid` takes an optional vulnerability, used only here until 0.1.63. Cautious Competing and Penalty doubles dials limit it, and a call another dial chose stands.
  - `leaveDoubledCue` stops `sim` bots passing partner's doubled cue-bid. Without it, much of the predicted gain came from doubling cue-bids.
  - Bid-only: +0.33 [+0.16, +0.50] over 0.1.55 (900 boards), and +0.24 [+0.12, +0.36] when the opponents are Advanced rules bots (1094 boards). In real play (`--contested candidate --skip-equal`, both sides otherwise alike): **+0.42 [+0.25, +0.59]** on 1050 boards, which meets the +0.3 gate.
- **Simulated bid hints (0.1.57, 2026-12-22):** `createBot(...).decideBid` returns the call with what the simulation found (`weighContested`, `weighGame`), and `chooseBid` is its call, so a hint cannot differ from the bot.
  - `suggestBid` takes the solver and vulnerability. Its reason is the call's meaning, then the simulation's result. Games and slams that make on under a fifth of the layouts are left out.
  - Check: 931 hints on 101 random deals (SAYC and 2/1) all matched the bot's call. Online hints still use the rules.
- **Whole decisions in the worker (0.1.59, 2026-12-22):** `bot.worker.ts` runs the `sim` bot or hint itself (`botQuestions.ts`), not only DDS. `botWorker.ts` asks it, and answers by the rules on the page if the worker fails.
  - Longest page freeze for one contested hint, before and after: 80 ms and 8 ms on a desktop, 510 ms and 22 ms with a 6x CPU slowdown. Three auto-played hands gave the same calls and cards as 0.1.58.
- **Explanations from meanings (0.1.60, 2026-12-22):** the prose stays, because `meaningOf`'s ranges are deliberately loose (for sampling) and text built from them would say less. `explainBid` now takes how forcing a new suit is, and the most points a call can hold, from `meaningOf`.
  - Every kind of explanation was checked against the hands of bots that made the call. Share of claims that were wrong for Expert bots, before and after: points 7.3% and 3.2%, suit lengths 2.4% and 0.1%, "forcing" calls partner passed 3.9% and under 0.1%. `explain.test.ts` keeps them there.
  - The check also corrected `readCall`: checkback in opener's own minor, Stayman and transfers over a doubled 1NT and a 1NT overcall, and new suits over a preempt or an overcall. Rule-based bidding is unchanged (no different call in about 100,000 deals), and conformance is still 99.1% with no forcing violations.
- **Strong minor raises (0.1.61, 2026-12-22):** the rules had no response to 1♣ or 1♦ with support, no other suit to show, and 13–15 points unbalanced or 16+ points. `firstResponse` (`forcing.ts`) filled the gap with a raise to three, which opener takes as 10–12 and usually passes. It now bids 3NT, or 4NT (ace ask) with 19+ balanced or 17+ unbalanced.
  - Choices were compared by forcing each response and bidding on: 3NT gained 6.5 IMPs over the raise (1,744 hands), and at 17+ with a singleton 4NT gained a further 5–10 over 3NT.
  - The fix gains 5.8–6.2 IMPs (±0.5) a hand double-dummy, for Beginner, Expert and key-card pairs alike. The hand comes up about once in 1,000 deals, so it is about 0.005 IMPs a board. The slam tries make 75% of the time.
  - `auctionBounds` now caps the minor raise at 12 points, as it did for majors.
- **Answers to a direct 1NT overcall (0.1.62, 2026-12-22):** advancer bid any long suit naturally, the opened one included, but the overcaller read the opened suit as an ask.
  - `naturalOverOvercall` (`reading.ts`) is now the one definition, used by the forcing reading, `shownBy` and `partnersNotrumpOvercall` (`notrump.ts`), which passes it. `explainBid` follows the forcing reading.
  - Advancer's natural minor could hold 10–13 points, so those hands (no four-card major) now bid 3NT.
  - `shownBy` no longer reads a direct 2♦ or 2♥ as a transfer. Only the pass-out seat plays those.
  - Old against new on the same deals (7,448 overcalls, double-dummy): +2.9 ± 1.2 IMPs on the 66 hands the overcaller now passes, and +7.2 ± 1.1 on the 64 that now bid 3NT.
- **Vulnerability in game and slam decisions (0.1.63, 2026-12-22):** `weighGame` scores with the table's vulnerability (`SimBidSettings`). Only our side's matters, as we declare every contract compared.
  - 10,184 deals where the rules passed a part-score, scored vulnerable and finished by the rules: 302 more games are bid (3 in 100 deals), gaining +0.43 IMPs each [−0.42, +1.28], about 0.01 a board. It is kept because it is the correct score, not because the gain is proven. Slam odds hardly depend on vulnerability, so slams were not measured.
  - The margin stays at 0.5 IMPs: the total gain vulnerable is flat for margins from 0 to 1.
  - All simulated vulnerable games together gain +2.1 ±0.4 IMPs each (predicted about 3.0), and non-vulnerable ones +1.3 ±0.3.
- **Replayed layouts for game and slam (0.1.64, 2026-12-22):** `weighGame` now judges only layouts on which the rules would have made the other players' calls, as `weighContested` does. The shared code is `replay.ts` (`consistentLayouts`).
  - 2,239 deals with four Experts, bid the old and new way and finished by the rules (double-dummy). Changed decisions gain, not vulnerable and vulnerable: game +1.3 ±0.8 and +2.5 ±1.0, slam +2.9 ±2.5 and +3.4 ±2.9 IMPs. Game predictions are still about 0.7 too high; slam predictions are close.
  - One Expert among Advanced or Intermediate rules bots (8,472 deals): game +0.7 ±0.8 and +1.1 ±1.1, slam +1.7 ±2.9 and +1.4 ±3.4.
  - With fewer than 10 layouts (13% of decisions) the rules' call stands: bidding on from unfiltered layouts gained nothing there. The 0.5 margin stays, as totals are flat around it.
  - Dealing and replaying takes 115 ms at the median and 0.66 s at p99 (Node, busy machine), and longest, up to 1.3 s, when too few layouts are found.
- **Game on partner's range (0.1.65, 2026-12-22):** `knownValues`, the fallback for contested auctions at every level and in both engines, added only partner's minimum. It now adds half the width of partner's range (`auctionBounds`): up to 3 points for a major game in a known fit, up to 2 for 3NT and penalty doubles.
  - Ranges 3 points wide or less add nothing (3NT on 9 points opposite an overcalled 1NT lost 0.9 to 1.8 IMPs). The minors, cue-bids and slam tries gained nothing and still need the minimum.
  - New pairs against the old rules on 97,746 fresh deals, each side in turn, double-dummy: 5,119 changed results gain +1.64 ±0.16 IMPs not vulnerable and +2.14 ±0.22 vulnerable, about 0.05 a board. Expert, Advanced and Intermediate all gain. Of nine cap pairs tried on other deals, 3 and 2 gained the most.
  - The `sim` engine's rules gain the same: +1.57 ±0.16 and +2.04 ±0.23 on 4,778 changed results (85,976 deals, no solver). Matches with simulated decisions on top were not run.
  - Four Beginners at normal aggression never contest an auction, so nothing changes among themselves. Beside stronger or aggressive bots or people they follow the same rule, which was not measured.
  - Conformance is about 0.06 points lower, 99.0%: some game calls hold a few points fewer than `shownBy` reads. `readCall` still reads the new penalty doubles as takeout.
- **Not done:** timing on a real iPad.

The original sketch:
- `packages/bots/src/meaning.ts`:
  ```ts
  type Forcing = "none" | "invitational" | "oneRound" | "game";
  type BidMeaning = Readonly<{ hcp: Range; len: Partial<Record<Suit, Range>>; forcing: Forcing; artificial?: boolean; denies?: readonly string[] }>;
  function meaningOf(auction: readonly PublicBid[], index: number, style: Style): BidMeaning | undefined;
  ```
  - `belief.ts` consumes `meaningOf`, replacing the ranges added to `shownBy`, and `explainBid` produces its text from it. That leaves one source of meaning.
- **Conformance harness:** over 10k seeded deals, every bot call must satisfy its own `meaningOf`. Any failure is either a bug in the rules or a wrong meaning, and both get fixed. Forcing violations, meaning a pass after a `oneRound` or `game` forcing call, must be zero. Add a hard check for this in `createBot`.
- **Fixes in order of measured loss** from Phase 1. Likely candidates:
  - `knownValues` uses partner's maximum and midpoint, not the minimum;
  - RKCB 1430/3014 with the queen ask, replacing 4-ace Blackwood;
  - game and slam decisions from the combined range.

  Each fix gets its own commit, version bump and CHANGES entry.
- **Optional, later:** for the `sim` engine only, in competitive decisions at the 4 level or higher and for doubles, sample about 30 layouts from the belief state. Then use `CalcDDTable` (WASM in the client) or the TS engine to compare `pass`, `double` and `bid on` by expected score.

### Phase 6: Compute boundary and rollout
- Solo: the `sim` engine first appears as an opt-in "Bot engine" setting, using the same setting the BEN plan defines.
- Online tables: the decision follows section 3. Server time was measured on 2026-12-22 ("Phase 6: server time" in `docs/bot-strength-baseline.md`). Built in 0.1.66 (`ONLINE_BOT` in `packages/bots/src/player.ts`, used by `chooseBotAction` and the online hints):
  - Online Expert bots get the endgame solver with a limit of 10,000 nodes a decision, deciding on the layouts solved when the limit is reached. They also get key-card Blackwood and the forcing-pass guard, which cost almost no time.
  - Left out: the simulated-auction opening lead (too slow for its gain) and everything that needs a double-dummy solver before the last five tricks.
  - Online hints use the same setting. A person and an Expert bot play key cards together; two people keep plain Blackwood. Benchmark tables follow since ladder version 2 (0.1.67).
- Benchmark ladder: version 2 landed in 0.1.67. `BENCHMARK_ENGINE_VERSION` is `contractplay-bots-v2` (now in `packages/benchmark`), and benchmark tables play the online bots. Migration 0015 moves the active cohort to v2 profiles and retires v1. The "Main" cohort stays on manual start.
- Update TODO.md, CHANGES.md, the README bot description, and the BEN plan's interfaces as each phase lands.

---

## 3. Cloudflare Workers feasibility

**Checked 2026-12-22:** the Workers limits page gives Free 10 ms CPU per HTTP request, and Paid 30 s by default (up to 5 minutes). The Durable Objects page gives 30 s per invocation, alarms included, without saying whether that holds on Free. Memory is 128 MB per isolate. An occasional overrun is tolerated; the size of the allowance is not published.

**Before that check:** the current Workers and Durable Objects CPU and memory limits. Understood limits: Free is about 10 ms CPU per invocation; Paid defaults to 30 s and can be configured higher; an isolate has about 128 MB. TODO.md already lists confirming free-plan CPU as open.

| Bot turn | CPU (estimate, to measure in Phase 2/4) | Memory |
|---|---|---|
| Rules bot (today) | < 1 ms | negligible |
| TS endgame, ≤ 4 tricks left, ≤ 70 layouts | ~1–15 ms | TT ≤ 4 MB |
| TS endgame, 5–6 tricks left, enumerated | ~10–150 ms | ≤ 8 MB |
| PIMC 20 layouts, early trick, TS engine | ~0.2–3 s | 8–16 MB |
| PIMC 20 layouts, WASM DDS (browser) | ~0.1–1 s | DDS WASM heap, measure |
| Sampled lead (50–100 layouts, TS) | ~0.3–3 s | 8–16 MB |

**Recommended boundary:**
- **Solo, in the browser Web Worker:** full PIMC with WASM DDS, a deadline of about 1.5 s per card, and the rules card as fallback. This needs no server cost.
- **Online tables on a Durable Object:**
  - **Free plan:** rules plus the TS endgame, capped at about 5 ms of nodes. Turn the endgame off if measurements break the limit.
  - **Paid plan** (the owner's decision): TS PIMC with a CPU budget of about 300–500 ms per turn.
  - **Either plan:** do not block the alarm or request on a slow turn.
- **External service:** only if neural inference is wanted. Reuse the BEN service host behind the planned `/api/bots/*` proxy and Cloudflare Tunnel, and add a DDS endpoint there rather than running a second service. Do not build a separate native-DDS service for PIMC alone, because the browser already has WASM DDS.
- **Benchmark:** the offline Node harness is the acceptance gate. The `sim` engine only joins the live ladder once online compute is settled.

---

## 4. Verification strategy

**Every phase:**
- `pnpm test`, `pnpm typecheck` and `pnpm lint` pass.
- No illegal calls or cards across the 10k-deal harness.
- The Beginner to Expert snapshot (`traits.regression.test.ts.snap`) does not change unless the change is intended and reviewed.
- Runs are deterministic: the same seed gives byte-identical harness JSON.
- Version bump and CHANGES.md entry for each change players will notice.

| Phase | Metric | Acceptance |
|---|---|---|
| 0 | Hidden-info swap test; existing tests | Choice does not change; snapshots identical |
| 1 | Harness reproducibility; baseline doc | Two runs identical; baseline report committed |
| 2 | `solve` vs `bridge-dds` on 2000 positions | 100% equal trick counts |
| 2 | Solver speed | p95 < 5 ms at ≤ 4 tricks left; record full-deal p50/p95 |
| 2 | Endgame DD loss in tricks 9–13 (sim vs Expert) | ≥ 80% lower; no change before trick 9 |
| 3 | Sampler | All layouts consistent with known voids and hand sizes; loosening rate < 5% on suite auctions |
| 3 | Lead DD loss (trick 1, defenders) | Mean ≥ 20% lower than Expert baseline; `lead-sample.mjs` pairing ≥ 0 tricks/board, interval excludes negative |
| 4 | Declarer shortfall, defence excess, tricks below DD | Each ≥ 30% lower than Expert |
| 4 | Play-only match, 1000 boards | sim ≥ +0.5 IMP/board, 95% CI > 0 |
| 4 | Latency | Solo p95 ≤ 1.5 s/card; timeout fallback ≤ 1% of turns |
| 5 | Meaning conformance, 10k deals | ≥ 99% conformance; 0 forcing violations |
| 5 | Bid-only match, 1000 boards | ≥ +0.3 IMP/board, CI > 0; each targeted loss category down; no other category up by more than noise |
| 6 | Live ladder after rollout (sim profile vs Expert) | Rating gap > 2× combined deviation after enough sessions |
| 6 | Online turns | CPU per turn within budget (Workers analytics); 0 stalled turns |

**Main files to touch:**
- `packages/core/src/{bots.ts,game.ts}`
- `packages/bots/src/{play.ts,player.ts,claim.ts,inference.ts,hints.ts,leadTrial.ts}`
- new `packages/bots/src/{random.ts,belief.ts,meaning.ts,dd/*}`
- `apps/client/src/doubleDummy.worker.ts`
- `apps/server/src/{benchmark-double-dummy.ts,table-object.ts}`
- `packages/table/src/hand.ts:299`
- `scripts/bot-bench.mjs`

**Reuse:**
- `checkClaim` kernel
- `serializeDdsDeal` (`apps/client/src/ddsDeal.ts`)
- Node `bridge-dds` loader hook (`scripts/review-play.mjs`)
- `playContextFor`
- `diagnosticOutcome`
- the benchmark IMP scoring
- `explainBid` / `explainPlay`
