# Bot strength baseline (2026-12-20)

This is the Phase 1 baseline of [the stronger-bots plan](superpowers/plans/2026-12-20-stronger-bots.md). It measures the rule bots at version 0.1.50 with `scripts/bot-bench.mjs`. Summary JSON for every run is in [`bot-benchmarks/2026-12-20/`](bot-benchmarks/2026-12-20/).

## How to reproduce

```sh
pnpm build
node scripts/bot-bench.mjs --boards 1000 --candidate expert:SAYC --baseline advanced:SAYC --mode full --out report.json
```

- **Bots:** a bot is written `skill:style[:aggression]`.
- **Boards:** seed 20261220. Dealer rotates N, E, S, W, and vulnerability follows the standard 16-board cycle.
- **Tables:** each board is played twice. The candidate sits North–South at table A and East–West at table B. IMPs are the candidate's.
- **Modes:**
  - `play` gives both tables the baseline's auction, so only card play differs.
  - `bid` scores both auctions with double-dummy tricks, so only bidding differs.
- **Analysis:** double-dummy analysis is `bridge-dds` 1.4.0. It runs only after each board is over; the bots never see it.
- **Repeatability:** the same arguments give byte-identical JSON. A bot played against itself scores exactly 0.
- **Run time:** about 10 minutes for 1000 boards on one core, most of it spent solving the double-dummy table. Runs on separate cores can go in parallel.

## Head-to-head (1000 boards, SAYC unless stated)

| Candidate vs baseline | Mode | IMPs/board | 95% CI | Boards won/lost |
|---|---|---|---|---|
| Expert vs Advanced | full | +1.94 | [+1.65, +2.24] | 532 / 162 |
| Expert vs Advanced | play only | +1.98 | [+1.69, +2.27] | 533 / 161 |
| Expert vs Advanced | bid only | −0.03 | [−0.10, +0.05] | 10 / 13 |
| Advanced vs Intermediate | full | +1.84 | [+1.54, +2.14] | 509 / 176 |
| Expert vs Intermediate | full | +3.60 | [+3.29, +3.92] | 693 / 111 |
| Expert 2/1 vs Expert SAYC | full | +0.01 | [−0.06, +0.10] | 15 / 13 |

## Where the points go

**Bidding** (IMPs lost against double-dummy par, per side per board):

| Bot | Lost | Biggest losses (count, IMPs over 1000 boards × 2 tables) |
|---|---|---|
| Expert SAYC | 2.57 | missed slam 108×, −1379; overbid 190×, −1313; missed game 152×, −1166; outbid 166×, −1062 |
| Advanced SAYC | 2.56 | missed slam 107×, −1360; overbid 188×, −1310; missed game 148×, −1135; outbid 169×, −1087 |
| Intermediate SAYC | 2.57 | missed slam 108×, −1375; overbid 175×, −1231; outbid 185×, −1162; missed game 144×, −1103 |

**Card play** (tricks each side's cards gave away against double-dummy, per hand; Expert vs Advanced, full mode):

| Bot | Declarer: total | lead | tricks 1–7 | tricks 8–13 | net shortfall | Defence: total | lead | tricks 1–7 | tricks 8–13 |
|---|---|---|---|---|---|---|---|---|---|
| Expert | 2.33 | – | 1.70 | 0.63 | 0.05 | 1.94 | 0.33 | 1.13 | 0.48 |
| Advanced | 2.67 | – | 1.50 | 1.18 | 0.74 | 2.28 | 0.39 | 0.99 | 0.91 |

*Net shortfall* is declarer's double-dummy tricks minus the tricks actually taken. Defensive mistakes partly offset declarer's own losses, which is why it is much smaller than the declarer total.

## What this says

1. **Every difference between the levels comes from card play.** Expert beats Advanced by about 2 IMPs a board, and the play-only match reproduces the whole margin while the bid-only match is a tie. Bidding loses about 2.57 IMPs a side at every level, and SAYC and 2/1 are equal.
2. **Card play still loses a lot.** Expert gives away about 2.3 tricks as declarer and 1.9 as defender on each hand. Most of that is in tricks 1–7 (1.7 and 1.1), where Phase 4 (PIMC) applies. Tricks 8–13 cost 0.63 and 0.48, which is the Phase 2 endgame target. The opening lead costs 0.33 a hand.
3. **Bidding is the largest single pool, but double-dummy par overstates it.** Missed slams and overbids lead. Double-dummy slams are often not biddable with real information, so the bid-only match, not par, is the gate for Phase 5.
4. **The offline harness separates levels that the live ladder cannot.** Expert vs Advanced is +1.94 [+1.65, +2.24] here, while the live ladder has them within one deviation. The live cohorts mix aggression settings and partners, so the two are not directly comparable. Still, 1000 offline boards decide a 0.3 IMP difference.

**Decision:** keep the plan's order. Phase 2 (endgame) and Phase 4 (PIMC) target card play, which is where all the measured difference between levels is. Phase 5 bidding work starts with missed slams, overbids and missed games, using the bid-only mode as its gate.

## Live ladder diagnostics

Since 0.1.51 the live ladder uses the same diagnosis (`packages/benchmark/src/diagnostics.ts`) in `apps/server/src/benchmark-double-dummy.ts`, as metric version `dd-metrics-v2`: a signed gap, its IMPs and a category for each seat's partnership. Before that, an absolute gap went to all four seats. Older jobs are rebuilt from their stored baselines with `POST /api/admin/benchmarks/jobs/{jobId}/double-dummy`.

## Phase 2: endgame engine (2026-12-21)

The `sim` engine is the rules bot plus the double-dummy endgame. With at most 5 tricks left, it lists every layout of the unseen cards and plays the card that makes or beats the contract on the most layouts (`packages/bots/src/dd/endgame.ts`). A bot written `skill:style:aggression:sim` uses it. Summary JSON is in [`bot-benchmarks/2026-12-21/`](bot-benchmarks/2026-12-21/). The bidding is unchanged, so the full and play-only matches against Expert reach the same contracts and give the same result.

| Candidate vs baseline | Mode | IMPs/board | 95% CI | Boards won/lost |
|---|---|---|---|---|
| Expert + sim vs Expert | full (= play only) | +1.34 | [+1.16, +1.52] | 340 / 22 |
| Advanced + sim vs Advanced | full | +3.29 | [+3.04, +3.55] | 693 / 9 |

Tricks given away against double-dummy, per hand:

| Bot | Declarer: tricks 1–7 | tricks 8–13 | net shortfall | Defence: lead | tricks 1–7 | tricks 8–13 |
|---|---|---|---|---|---|---|
| Expert | 1.44 | 0.47 | 0.50 | 0.33 | 0.86 | 0.42 |
| Expert + sim | 1.44 | **0.24** | 0.08 | 0.33 | 0.86 | **0.23** |
| Advanced | 1.91 | 1.24 | 0.91 | 0.39 | 1.44 | 0.81 |
| Advanced + sim | 1.91 | **0.45** | −0.27 | 0.39 | 1.44 | **0.42** |

- **Nothing changes before the endgame.** The lead and tricks 1–7 are identical.
- **Late-hand losses roughly halve for Expert and fall by about two-thirds for Advanced.** That is short of the plan's "80% lower" target. Part of the remaining loss is in trick 8, which the engine does not reach. The rest is loss no player can avoid without seeing all the cards, such as a guess that depends on the layout. Phase 3 (beliefs from the auction) and Phase 4 (sampling earlier in the hand) target those.
- **Time per card** (Node, while the machine ran three matches and other work): p50 0.1 ms, p95 31 ms, p99 255 ms, and a worst case of 2.6 s. Rules cards take p95 0.4 ms. The node budget fixes the result, not the time, so the slow tail should be measured on real devices before the engine reaches players.

## Phase 3: opening leads (2026-12-21)

The `sim` engine's opening lead reads the auction (`packages/bots/src/lead.ts`, weights fitted to double-dummy results). Rules Expert keeps its old lead, which ignores the auction. Summary JSON is in [`bot-benchmarks/2026-12-21/`](bot-benchmarks/2026-12-21/) (`lead-bench.json`, `lead-match-*.json`).

**Double-dummy lead loss** (`scripts/lead-bench.mjs`, 4000 boards of Expert auctions, seed 20261222, which the weights were not fitted on). These are the defenders' tricks given away by the lead, against the best lead:

| Lead | All | Notrump | Suit contracts | Best lead found |
|---|---|---|---|---|
| Expert (rules) | 0.299 | 0.428 | 0.245 | 75% |
| Expert + sim | **0.244** | **0.365** | **0.193** | 80% |

The difference is −0.055 tricks a lead [−0.072, −0.039], or 18% fewer, against the plan's 20% target.

**Real play** (one-off variant of `bot-bench.mjs`, play-only, Expert against Expert, with only the opening lead different):

| Seed | Style | IMPs/board | 95% CI | Defence lead loss: new / old | All defence: new / old |
|---|---|---|---|---|---|
| 20261220 | SAYC | +0.09 | [−0.08, +0.26] | 0.258 / 0.326 | 1.578 / 1.629 |
| 20261223 | SAYC | +0.06 | [−0.11, +0.23] | 0.229 / 0.299 | 1.597 / 1.600 |
| 20261224 | 2/1 | +0.05 | [−0.11, +0.20] | 0.260 / 0.293 | 1.664 / 1.695 |
| 20261225 | SAYC | −0.04 | [−0.20, +0.13] | 0.266 / 0.323 | 1.619 / 1.600 |

- **The lead itself improves as much in play as it does on paper.**
- **Most of that comes back in the later tricks.** All defensive play together improves by about 0.02 tricks a hand. The rules defence that follows was tuned around the old leads, and a double-dummy gain on the lead assumes a perfect continuation.
- **The match gain is +0.04 IMPs a board over 4000 boards, which is not distinguishable from zero.** So the lead stays behind the `sim` engine.
- **Sampling alone is weaker.** A simulated lead (DDS on 32 layouts sampled from the belief, best average) lost 0.285 tricks on 600 boards, where the old lead lost 0.307 and the fitted lead 0.255.

## Phase 4: card play by sampling (2026-12-21)

The `sim` engine now plays every card after the opening lead by sampling (PIMC, `packages/bots/src/pimc.ts`). It deals 20 layouts of the unseen cards that fit the auction and the play (`sampleLayouts`), solves each with double-dummy DDS, and plays the card worth most: tricks plus 2 for each layout where it makes or beats the contract. The rules card stands unless another card is worth more than 0.1 (declarer) or 0.25 (defender) above it. The endgame enumeration still takes over with 5 tricks or fewer. Benchmarks give the bot WASM DDS through `scripts/lib/dds.mjs`; summary JSON is in [`bot-benchmarks/2026-12-21/`](bot-benchmarks/2026-12-21/) (`pimc-*.json`).

| Candidate vs baseline | Mode | Boards | IMPs/board | 95% CI | Boards won/lost |
|---|---|---|---|---|---|
| Expert + sim vs Expert, SAYC | play only | 1000 | **+3.94** | [+3.66, +4.22] | 740 / 37 |
| Expert + sim vs Expert, 2/1 | play only | 500 | **+4.00** | [+3.62, +4.38] | 387 / 26 |

Tricks given away against double-dummy, per hand (SAYC match; the baseline's figures are for its play against the candidate):

| Bot | Declarer: all | tricks 1–7 | tricks 8–13 | net shortfall | Defence: all | lead | tricks 1–7 | tricks 8–13 |
|---|---|---|---|---|---|---|---|---|
| Expert | 1.81 | 1.42 | 0.39 | 0.85 | 1.37 | 0.32 | 0.80 | 0.25 |
| Expert + sim | **0.67** | 0.51 | 0.16 | −0.70 | **0.96** | 0.23 | 0.57 | 0.16 |

- **Declarer gives away 63% fewer tricks, and the defence 30% fewer.** That meets the plan's 30% target for both. Declarer's net shortfall is negative because the rules defenders give tricks away.
- **The margins hardly matter.** Smaller margins (0.05 and 0.1) gained +0.14 IMPs a board [−0.04, +0.32] on the same 500 boards, and a contract weight of 4 gained +0.07 [−0.04, +0.18]. Neither is significant, so the defaults stay.
- **Time per card** (Node, 8 matches at once on one machine): p50 6 ms, p95 0.3 s, p99 1.2 s, worst 5.8 s; DDS took 6.4 ms a solve on average under that load and about 2.4 ms alone. In Chromium the worker solved 20 full deals in 0.27 s, loading WASM included. The browser solver stops at 1.2 s a card; past that the bot decides on the layouts solved, or plays the rules card when fewer than half are.

## Phase 5: bid meanings and simulated game and slam decisions (2026-12-21)

The `sim` engine now bids with three additions (`packages/bots/src/meaning.ts`, `strongPass.ts`, `simBid.ts`): it never passes a forcing call, it acts with strong hands the rules pass, and it judges game and slam by simulation. To judge game or slam, it deals 20 layouts of the other three hands that fit the auction and solves each double dummy. It bids game over partner's part-score, or slam over partner's game, when that gains more than 0.5 IMPs a board on average. Summary JSON is in [`bot-benchmarks/2026-12-21/`](bot-benchmarks/2026-12-21/) (`conformance-*.json`, `simbid-*.json`).

**Conformance** (`node scripts/bid-conformance.mjs --deals 10000 --bot expert:SAYC:normal:sim`): 99.1% of calls lie inside the point and length ranges they show, in both SAYC and 2/1, and no bot passes a forcing call. Rules Expert passes a game force 3 times in 10,000 deals.

| Candidate vs baseline | Mode | Seed | Boards | IMPs/board | 95% CI |
|---|---|---|---|---|---|
| Expert + sim vs Expert, SAYC | bid only | 20261220 | 1000 | +0.11 | [−0.05, +0.27] |
| Expert + sim vs Expert, SAYC | bid only | 20261224 | 1000 | +0.19 | [+0.03, +0.36] |
| Expert + sim vs Expert, 2/1 | bid only | 20261220 | 1000 | +0.13 | [−0.04, +0.29] |
| Expert + sim vs Expert, SAYC, margin 1.0 | bid only | 20261220 | 1000 | +0.15 | [−0.00, +0.29] |
| Expert + sim, simulated bidding vs rules bidding | full | 20261220 | 1000 | +0.16 | [−0.02, +0.33] |
| Expert + sim, simulated bidding vs rules bidding | full | 20261224 | 1000 | +0.21 | [+0.05, +0.38] |

The full matches give both sides the sim card play and keep the baseline to rules bidding (`--bid-sim candidate`). Boards whose two auctions match are not played (`--skip-equal`, 883 and 894 boards), because identical auctions give identical play.

Bidding losses against double-dummy par, SAYC seed 20261220, count over 1000 boards × 2 tables:

| Bot | Lost per side | Missed game | Missed slam | Overbid |
|---|---|---|---|---|
| Expert | 2.59 | 150 (−1155) | 107 (−1364) | 190 (−1313) |
| Expert + sim | 2.56 | 108 (−857) | 97 (−1213) | 238 (−1677) |

- **Bidding game and slam by simulation gains about 0.18 IMPs a board in real play** (two seeds pooled, about [+0.06, +0.30]). That is short of the plan's +0.3 target, but it is a gain, and it ships with the `sim` engine.
- **The belief needed maximums first.** A first version had no limits for limited calls and also stopped short of the rules' games. Its samples gave partner about 2.5 points too many when it raised to game, and the match was flat (+0.00 [−0.18, +0.18]).
- **Stopping short of the rules' games loses.** On 1200 auctions, the stops the simulation wanted predicted +2.0 IMPs each but lost 1.3, because the games made 94% of the time. Raising predicted +1.9 and gained 1.1, so only raising is used.
- **Forcing and strong-pass fixes are correctness, not strength:** they change about 2 boards in 1000.

## Phase 5: key-card Blackwood (2026-12-22)

`sim` Expert pairs now play Roman Key Card Blackwood, 1430 (`packages/bots/src/keycard.ts`), with the trump suit read from the public auction (`askTrump` in `reading.ts`). 4NT comes up in about 1 deal in 400, so the usual 1000-board match cannot measure it. `scripts/keycard-bench.mjs` bids many deals both ways, and scores double dummy the ones it changes. Its JSON is in [`bot-benchmarks/2026-12-22/`](bot-benchmarks/2026-12-22/).

| Key cards vs plain Blackwood | Deals | Contracts changed | IMPs | 95% CI |
|---|---|---|---|---|
| Rules bidding, SAYC | 240,000 | 79 | **+242** | [+48, +436] |
| Rules bidding, 2/1 | 240,000 | 86 | +174 | [−33, +381] |
| With simulated bidding, both styles, vs the 0.1.54 build | 22,042 | 11 | +75 | [−7, +157] |

- **Gain per change, not per board.** Key cards win about 2.5 IMPs on each contract they change, but that is only about 0.001 IMPs a board with rules bidding and 0.003 with simulated bidding. They do not close the gap to the plan's +0.3 target.
- **Simulated slams that ask first:** 90 of the 22,042 deals. 81 still reached six, 7 stopped in five (+76 IMPs) and 2 went on to seven (−4).
- **Much of the rules gain is 4NT over notrump.** After Stayman or a transfer, 4NT was answered as an ace ask with Stayman's 2♦ taken as trumps. It is now quantitative.
- **Grand slam threshold:** 29, 31 and 33 combined points gave +439, +430 and +385 IMPs on the same 300,000 deals, which is within noise. The bots use 31.
- **Conformance** (10,000 deals a style): still 99.1%, with no forcing passes, the queen and king asks included.

## Phase 5: competitive decisions by simulation (2026-12-22)

When the opponents hold the last contract and our side has acted, `sim` Experts now choose between passing, doubling and bidding on by simulation (`packages/bots/src/contested.ts`). The bid-only matches use the same deals at both tables, true vulnerability and double-dummy scoring. Summaries: [bid only](bot-benchmarks/2026-12-22/contested-bid-only.json), [full play](bot-benchmarks/2026-12-22/contested-full.json).

| Match | Mode | Boards | IMPs/board | 95% CI |
|---|---|---|---|---|
| vs 0.1.55, SAYC | bid only | 432 | +0.21 | [−0.05, +0.48] |
| vs 0.1.55, 2/1 | bid only | 468 | +0.44 | [+0.22, +0.66] |
| **vs 0.1.55, both** | bid only | 900 | **+0.33** | [+0.16, +0.50] |
| Same comparison, opponents Advanced rules bots | bid only | 1094 | +0.24 | [+0.12, +0.36] |
| Contested simulation vs without, SAYC | full | 700 | +0.44 | [+0.25, +0.64] |
| Contested simulation vs without, 2/1 | full | 350 | +0.37 | [+0.05, +0.69] |
| **Contested simulation vs without, both** | full | 1050 | **+0.42** | [+0.25, +0.59] |

The full matches are `node scripts/bot-bench.mjs --boards 70 --candidate expert:<style>:normal:sim --baseline expert:<style>:normal:sim --contested candidate --skip-equal` on seeds 20261301–20261315 (every third is 2/1). 866 boards had the same auction at both tables and count as 0 IMPs. This meets the plan's +0.3 gate for Phase 5.

- **Replaying the auction is what makes it work.** On 627 logged decisions, sampling from the belief ranges alone predicted +3.4 IMPs a change and gained 1.6. Keeping only layouts where the rules would have made the same calls, it predicted +3.2 and gained 2.7.
- **The opponents need not bid like the simulation assumes.** Against Advanced rules bots the gain is a little smaller but still clear.
- **Knowing the vulnerability helps:** on the logged decisions, +2.9 IMPs a change with it and +2.1 without.
- **Doubling cue-bids was a false gain.** The rules passed partner's doubled cue-bid, so the simulation learned to double cue-bids for +10 IMPs or more. Cue-bids are now never doubled this way, and `sim` bots no longer pass them.
- **Conformance** (5000 deals a style): 99.1%, no forcing passes. This check runs without a solver, so it covers the doubled cue-bid fix; simulated calls are held to the same ranges when they are chosen.
- **Time** (Node, idle machine): dealing and replaying takes 77 ms at the median and 222 ms at worst, on the main thread. Solving takes 0.6 s at the median and 1.4 s at p90, in the browser's worker with its 1.2 s budget. Phones are not measured.

## Phase 6: server time (2026-12-22)

Which solo-only parts of the `sim` engine could online tables run without simulation? Online bots decide inside the table's alarm, one decision each. Node on one machine, with other measurements running; the local Workers runtime (workerd) took the same time as Node on 156 endgame positions.

**Live service** (`wrangler tail`, four hands at one private table, today's rules bots): 192 of 193 alarms used 0–3 ms of CPU. The first alarm of the new table used 11 ms and still finished normally, so one run past 10 ms is tolerated. Regular runs past 10 ms were not tested. A fresh Node process shows the same start-up cost: about 15 ms for the first bid.

**Time and gain per part**, added to Expert (SAYC and 2/1). Card play is matched over the same auctions, bidding by double-dummy result, both with and without the part for the whole pair:

| Part | Time: mean / p99 / worst | IMPs/board vs rules Expert |
|---|---|---|
| Key-card Blackwood and forcing-pass guard | no measurable addition | +0.008 ±0.003 (91,309 boards; +1.1 ±0.5 on the 685 that change) |
| Opening lead that reads the auction | 12 / 62 / 86 ms | +0.03 ±0.19 (1,068 boards) |
| Endgame, solo limit (1.5 million nodes) | 8 / 157 / 438 ms | +1.35 ±0.14 (1,731 boards) |
| Endgame, 10,000 nodes, all layouts or none | 1.1 / 4.1 / 18 ms | +0.72 ±0.13 (1,068 boards) |
| Endgame, 5,000 nodes, using the layouts solved | 0.9 / 4.5 / 18 ms | +0.92 ±0.12 (1,731 boards) |
| **Endgame, 10,000 nodes, using the layouts solved** | **1.3 / 5.9 / 27 ms** | **+1.05 ±0.13** (1,731 boards) |
| Endgame, 20,000 nodes, using the layouts solved | 1.9 / 9.4 / 40 ms | +1.24 ±0.14 (1,731 boards) |

- **"Using the layouts solved"** solves them in a seeded random order. At the limit it chooses on those done, or plays the rules card when fewer than 8 are. The table was measured with a patched copy; `minSolved` in `endgameChoice` is the version in the code.
- **At 10,000 nodes**, 0.17% of endgame decisions took more than 10 ms once warm. In fresh processes the first one took 11 ms (median; worst 26 ms).
- **As built (0.1.66, `ONLINE_BOT`)**, bidding and play together against the old online Expert: +1.02 ±0.03 IMPs/board on 28,509 boards. Endgame decisions took 0.9 ms on average (99% under 5.5 ms, 0.08% over 10 ms, worst 41 ms with 14 processes running); bids 0.2 ms, earlier cards under 0.1 ms.
- **Live after release (2026-12-22, `wrangler tail`):** one private table, three hands to trick 11: 146 of 149 alarms used 0–7 ms, and three went over 10 ms (18 ms for the first bid, then 26 and 21 ms on the first endgame decisions). The second and third hands stayed at or under 5 ms. Three tables at once: 6 of 193 logged alarms used 12–32 ms, again on first decisions; the log missed about a third of the alarms. No logged alarm failed. If alarms start failing, lower `ONLINE_BOT.endgame.maxNodes`.
- **Advanced would gain more** (+3.25 ±0.39 on 428 boards), but that would blur the levels, and solo gives the endgame to Expert only.
