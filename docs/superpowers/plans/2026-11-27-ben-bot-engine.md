# BEN Bot Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status (2026-12-31): built in 0.1.88 for solo and 0.1.89 for online tables, and switched on in 0.1.90. BEN clearly beat the solo Expert in the trial (Task 1). It runs on the owner's own machine: see [Running the BEN service](../../ben-bot-service.md). Next: hands on a real iPad.** The plan was first written on 2026-11-27 and rewritten on 2026-12-29 against BEN 0.9.0.10 and ContractPlay 0.1.87.

**Goal:** Let solo players have BEN (the open-source neural-network bridge engine, `lorserker/ben`) play their custom bots, with the built-in bot taking over whenever BEN is slow, unreachable, or answers something illegal.

**Architecture:** BEN runs as a separate, unmodified HTTP service on its own host; ContractPlay never bundles it. The Worker proxies `/api/bots/ben/*` to that host, so the BEN address and key stay secret and use is limited to signed-in accounts. `packages/bots` gains a platform-neutral `createBenBot(config, transport, fallback)` that implements the existing `BotPlayer` interface. It encodes the seat's own view into BEN's query format, validates the answer, and otherwise asks `fallback`. The solo client supplies the `fetch` transport and the fallback.

**Tech Stack:** TypeScript, Vitest, Cloudflare Workers (`@cloudflare/vitest-plugin`), React client, BEN `gameapi.py` (Python/Flask, GPL-3.0).

**Spec:** None. The design decisions are recorded below. They come from the 2026-11-27 discussion of external engines (WBridge5 is closed-source and Windows-only, GIB is proprietary to BBO, and BEN is the one engine we can use) and from the 2026-12-29 trial.

## What the trial has shown

BEN 0.9.0.10 (commit `52ac053`) ran natively on the owner's PC (Core Ultra 7 155H, WSL2, no graphics card) on 2026-12-29.

**Strength.** 160 boards, each at two tables with the sides swapped, BEN against the solo Expert on Simulation, both bidding SAYC:

| | Result |
|---|---|
| Match | BEN ahead by 2.32 IMPs a board, 95% interval 1.42 to 3.22 (371 IMPs in all) |
| Boards | BEN won 85, lost 32, tied 43 |
| Bidding alone, scored double dummy | BEN ahead by 1.03 IMPs a board (0.24 to 1.83) |
| Tricks lost per hand as declarer | BEN 0.53, Expert 0.78 |
| Tricks lost per hand in defence | BEN 0.72, Expert 0.85 (the intervals overlap) |
| Illegal calls or cards from BEN | none |

BEN's opening leads were no better than the Expert's (0.28 and 0.24 tricks lost). Not tried: 2/1, BEN with a rule-bot or human partner, and part scores.

**Cost.** Bidding and play each take one request at a time.

| | 4 processor threads, one table | 8 threads, two tables at once |
|---|---|---|
| Bid: half within / 95% within / slowest | 0.3 s / 3.6 s / 20 s | 0.8 s / 4.1 s / 17 s |
| Card: half within / 95% within / slowest | 0.3 s / 2.0 s / 14 s | 0.5 s / 2.0 s / 15 s |
| Opening lead: half within / 95% within / slowest | 1.6 s / 6.0 s / 9 s | 1.4 s / 6.9 s / 14 s |
| Over 8 s | 9 of 3,029 (0.3%) | 18 of 5,047 (0.4%) |
| Peak memory | 2.0 GB | 2.4 GB |

Start-up took 42 s the first time. Disk: about 4.5 GB. The PC's processor is fast, so a rented VM will probably be slower.

## Design decisions

- **BEN only, as a network service.** BEN is GPL-3.0, not AGPL. Calling an unmodified BEN over HTTP does not put ContractPlay under the GPL. Do not vendor, bundle, or patch BEN in this repository.
- **Solo play only, and only seats played by the custom bot**, including auto play for the user's seat. Characters keep their own bots and personalities. Dummy goes with declarer: BEN plays both hands when declarer is its own, and neither when declarer is a character.
- **A dropped turn stops waiting for BEN.** Taking a card back or changing a setting aborts the request without asking the fallback, and doesn't count as a BEN failure.
- **MiniBridge and benchmark practice are left out.** MiniBridge stays with the built-in bots: it has no auction, and BEN needs one. So does benchmark practice (`onlineBots`), which must reproduce a chosen profile. Online tables and benchmark profiles are follow-ups.
- **BEN is a setting of its own, not a third "Expert bots" choice.** `BotEngine` (`"rules" | "sim"`) also decides how Expert characters play, key-card Blackwood and built-in Hints, so it stays as it is. The new setting is "Custom bots play with": Built-in or BEN.
- **BEN bids the table's system.** BEN takes the system by name in each request: SAYC is `SAYC`, and 2/1 is `BEN-21GF`. BEN does not know ContractPlay's own agreements, so its calls can still differ from the built-in call explanations. From 0.1.94, solo with BEN custom bots and online tables with any BEN seat use BEN for private hints through the authenticated proxy, with labeled Expert fallback.
- **BEN ignores skill, aggressiveness and dials.** They still decide how the built-in bot plays when it takes over.
- **The fallback is the bot the player would have had:** the simulating Expert in the browser's worker when "Expert bots" is Simulation and the skill is Expert, otherwise the rules.
- **Bots see only their own view.** Each request carries only the acting seat's hand, plus dummy once it is visible, plus public information. `playContextFor` already enforces this.
- **Results against BEN are not kept apart** (owner, 2026-12-29). They are recorded and shared like results against any custom bot, with no mark for the engine.
- **Forced cards are not sent.** With one legal card there is nothing to ask.
- **A failing BEN is left alone for a while.** Without this, a dead server would cost 13 s on every turn. After two failures in a row the client skips BEN for 60 s.
- **Cost control:** the proxy requires a signed-in account, allows 1,500 BEN requests per account per hour, and answers 503 when `BEN_API_URL` is unset, which is the default in development and tests. Three BEN bots need roughly 50 requests a hand, so the earlier limit of 600 would have run out after about 12 hands.
- **BEN answers one bid and one card at a time** (it holds one lock for each), so several players at once wait for each other. That is fine for a few solo players. More would need a second BEN process, each with its own memory.

## The BEN HTTP contract

Read from `src/gameapi.py` and `src/api_parse.py` at 0.9.0.10. Entries marked ✓ were also tried against the running server on 2026-12-29. Pin the version you deploy in `docs/ben-bot-service.md`.

- Requests are `GET /bid`, `GET /lead` and `GET /play` on port 8085. ✓
- `hand`, `seat` and `dealer` are required; `/play` also requires `dummy`.
- `hand` and `dummy` are written `S.H.D.C` with ranks `AKQJT98765432`, for example `AKQ.T98.765.432`. ✓
- **`hand` and `dummy` are always the full 13 cards as dealt, on every trick**, not the cards still held. Fewer is a 400 error ("has 12 cards, not 13"). ✓
- `seat` and `dealer` are `N`/`E`/`S`/`W`.
- `vul` is the table's vulnerability: `None`, `NS`, `EW` or `Both`. ✓ An unknown value is an error.
- `ctx` is the auction from the dealer, separated by single dashes: `P-1S-Db-Rd-1N` (`P` pass, `Db` double, `Rd` redouble, `N` notrump). ✓ BEN's documentation describes a form without separators, `--1S--`, with `--` for a pass. Both work. Never mix them: a `--` anywhere makes BEN read the whole text in the second form.
- `played` is every card played so far in order, suit then rank: `DQD2D4`. It includes the trick in progress. ✓
- `ourSystem` and `theirSystem` name the bidding systems. BEN can play `BEN-21GF`, `GIB-BBO`, `SAYC` and `Acol`. It can read more, `BBA-21GF` among them. An unknown name is an error, so ContractPlay's `2/1` must be translated. ✓ Without them BEN plays `BEN-21GF`.
- When declarer plays from either hand, send `seat` = declarer, `hand` = declarer's hand and `dummy` = dummy's hand. BEN refuses `seat` = dummy.
- The opening lead uses `/lead`, which needs a `ctx` that ends in a contract.
- Responses are JSON:
  - `{ "bid": "1S" | "PASS" | "X" | "XX", "explanation": "…", … }` for a bid ✓,
  - `{ "card": "S3", … }` for a lead or play ✓,
  - `{ "message": "…" }` when the auction or board is over,
  - `{ "error": "…" }`, mostly with status 400, or 429 over BEN's own limit. Treat any `error` as a failure, whatever the status.
- BEN drops requests whose `Host` is not in `--allowed-hosts` (HTTP 444).
- BEN limits requests per visitor address (100 a minute on `/play`). All of ContractPlay's come from the Worker, so run it with `--nolimit True` behind the key check. The Worker's own limit applies instead.
- `--record False` keeps BEN from logging the hands it is asked about.

## Tried end to end

On 2026-12-29 a local copy of the site, connected to BEN 0.9.0.10 through a proxy that checks the key, played whole solo hands in a browser with auto play, in SAYC and in 2/1: 146 requests, none refused, half within 0.2 s and the slowest 3.3 s. With BEN not answering, the built-in bots finished the hands. Not tried: a rented server, HTTPS, or a real iPad.

## Global Constraints

- `packages/core` and `packages/bots` stay platform-neutral: no `fetch`, `window`, or Worker APIs. The transport is injected.
- Every BEN answer is validated before it becomes an action, and an invalid answer never reaches `applyAction`.
- A bot turn must never stall. The proxy gives BEN 12 s (`BEN_WAIT_MS`), and the bot gives the whole request 13 s (`BEN_TIMEOUT_MS`), then falls back. (7 s and 8 s before 0.1.91: on the owner's machine a slam auction needed 8 s.) The proxy gives up first, so the client normally sees a clean error.
- Worker secrets: `BEN_API_URL` (base URL, no trailing slash) and `BEN_API_KEY`, sent upstream as header `X-ContractPlay-Key`. Never put them in Wrangler `vars`. Blank both in `apps/server/vitest.config.ts`, as for the relay key.
- Players' names, emails and account ids never go to BEN.
- Run checks with workspace commands: `pnpm test`, `pnpm typecheck`, `pnpm lint`.

## Review Focus

1. **BEN slow, down, or rate-limited in the middle of a hand.** The built-in bot plays that turn with no error at the table, and a dead BEN does not slow every turn. Tests: Task 3 "falls back on timeout" and "falls back on transport error", Task 4 "maps upstream failure to 502", Task 5 "rests after two failures".
2. **Hands rebuilt as dealt.** From the second trick on, `hand` and `dummy` must include the cards already played, each from the right seat. Test: Task 2 "sends full hands late in the play".
3. **Declarer playing a card from dummy.** The request must swap to declarer's seat and hand, and the returned card must be one of dummy's. Tests: Task 2 "encodes dummy's turn as declarer", Task 3 "accepts a dummy card on dummy's turn".
4. **BEN answers a revoke, a card not held, or an insufficient call.** The bot falls back, and the illegal action is never recorded. Tests: Task 3 "rejects a revoke", "rejects an insufficient bid".
5. **A stored BEN choice after the service is gone or the player signed out.** The setup still loads, the built-in bots play, and the setting is hidden. Tests: Task 5.
6. **Opening lead and the first card after it.** `/lead` before dummy is visible, `/play` after. Test: Task 2 "uses /lead before dummy is shown".

---

### Task 1: Trial on the owner's PC

BEN is installed in `~/ben-trial`, outside this repository. `match.mjs` there is a copy of `scripts/bot-bench.mjs` that can seat BEN.

- [x] Install BEN 0.9.0.10 without Docker and get a legal bid, lead and card from it.
- [x] Play full boards against the built-in bots through the HTTP contract above.
- [x] Play 160 boards, each at two tables with the sides swapped: BEN against the solo Expert on Simulation, both bidding SAYC. Record IMPs per board with the 95% interval, the bidding and card-play losses of each side, peak memory, and the times per bid, lead and card.
- [x] Put the results in "What the trial has shown".
- [x] **Decide (owner):** go on to Task 2, or stop. The owner chose to go on (2026-12-29). Suggested bar: BEN is ahead with the whole 95% interval above zero, and 99% of its answers come within 8 s. Both were met. If only its bidding or only its card play is better, consider using BEN for that part alone. BEN's authors publish a card-play-only image, `ben-cardbot`, that is about 150 MB instead of 2.1 GB; it was not tried.
- [ ] Measure the speed on the VM before paying for more than a month.
- [ ] Remove `~/ben-trial` once the owner no longer needs it.

### Task 2: BEN wire encoding

Earlier versions of this plan began by giving bots the dealer, vulnerability and auction. That is done: `PlayContext` carries `dealer`, `vulnerability`, `auction`, `contract` and `tricks` (completed tricks with seats), and `chooseBid` takes the vulnerability.

**Files:**
- Create: `packages/bots/src/ben/encoding.ts`
- Test: `packages/bots/src/ben/encoding.test.ts`

**Interfaces:**
- Produces:
  - `export type BenEndpoint = "bid" | "lead" | "play"`
  - `export type BenRequest = Readonly<{ endpoint: BenEndpoint; params: Readonly<Record<string, string>> }>`
  - `export function benHand(hand: Hand): string`
  - `export function benAuction(auction: readonly PublicBid[]): string`
  - `export function benCards(cards: readonly Card[]): string`
  - `export function benSystems(style: BiddingStyle): { ourSystem: string; theirSystem: string }`
  - `export function benBidRequest(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: BiddingStyle, vulnerability?: Vulnerability): BenRequest`
  - `export function benPlayRequest(context: PlayContext, style: BiddingStyle): BenRequest`
  - `export function parseBenBid(value: unknown): Bid | undefined`
  - `export function parseBenCard(value: unknown): Card | undefined`

- [x] **Step 1: Write failing tests**
  - `benHand` of a hand holding ♠AKQ ♥T98 ♦765 ♣432, in any input order, gives `"AKQ.T98.765.432"`. A void gives an empty segment: `"AKQJT98765432..."`.
  - `benAuction([pass, 1♠, double, redouble, 1NT])` gives `"P-1S-Db-Rd-1N"`, `[pass, pass]` gives `"P-P"`, and `[]` gives `""`.
  - `benSystems("SAYC")` gives `SAYC` for both sides. `benSystems("2/1")` gives `BEN-21GF` for ours and `BBA-21GF` for theirs.
  - "encodes a bid request": hand above, auction `[{seat:"west",bid:"pass"}]`, seat `"north"`, style `"SAYC"`, vulnerability `"None"` gives `{ endpoint:"bid", params:{ hand:"AKQ.T98.765.432", seat:"N", dealer:"W", vul:"None", ctx:"P", ourSystem:"SAYC", theirSystem:"SAYC" } }`. With an empty auction the dealer is the seat itself. A missing vulnerability is `"None"`.
  - "uses /lead before dummy is shown": a context with no `visibleHand` and declarer `south` gives endpoint `"lead"`, and the params have no `dummy` or `played`.
  - "encodes a defender's play": `played` joins the completed tricks' cards and then the current trick, for example `"DQD2D4D5H3"`.
  - "sends full hands late in the play": after five tricks and two cards of the sixth, `hand` and `dummy` are the 13 cards each was dealt.
  - "encodes dummy's turn as declarer": declarer `south`, acting seat `north` (dummy), `hand` = dummy's cards, `visibleHand` = declarer's cards. Params: `seat:"S"`, `hand` = declarer's full hand, `dummy` = dummy's full hand.
  - `parseBenBid`: `"PASS"`, `"P"` and `"--"` give `pass`; `"X"` and `"Db"` give `double`; `"XX"` and `"Rd"` give `redouble`; `"3N"` gives `3notrump`; `"8S"`, `""` and `42` give `undefined`.
  - `parseBenCard`: `"S3"` gives ♠3, `"HT"` gives ♥T, and `"S1"` or `"Z3"` give `undefined`.
- [x] **Step 2: Run** `pnpm test`. Expected: FAIL (module missing).
- [x] **Step 3: Implement** the functions in `encoding.ts`. A seat's full hand is the cards it still holds plus its own cards from `context.tricks` and `context.currentTrick`. Dealer is `context.dealer ?? auction[0]?.seat ?? seat`. Do not export the module from the package index yet; Task 3 does that.
- [x] **Step 4: Run** `pnpm test`. Expected: PASS.
- [x] **Step 5: Commit**: `git commit -m "Encode a seat's view for the BEN bridge engine"`.

### Task 3: BEN bot with a built-in fallback

**Files:**
- Create: `packages/bots/src/ben/benBot.ts`
- Modify: `packages/bots/src/index.ts` (export `createBenBot`, `BenTransport`, `BenRequest`, `BEN_TIMEOUT_MS`)
- Test: `packages/bots/src/ben/benBot.test.ts`

**Interfaces:**
- Consumes: Task 2; `isLegalCall` from `packages/bots/src/auction.ts`; core `legalCards` and `validatePlay`.
- Produces:
  - `export type BenTransport = (request: BenRequest) => Promise<unknown>`. It resolves to the parsed JSON body and rejects on failure.
  - `export const BEN_TIMEOUT_MS = 8000`
  - `export function createBenBot(config: BotConfig, transport: BenTransport, fallback: Pick<BotPlayer, "chooseBid" | "chooseCard">, options?: Readonly<{ timeoutMs?: number }>): BotPlayer`

- [x] **Step 1: Write failing tests.** Use a stub transport and a stub fallback.
  - "plays BEN's legal bid": the transport returns `{bid:"1S"}`, so the bid is `1spades`, and the transport saw endpoint `"bid"` and the config's system.
  - "rejects an insufficient bid": after `1notrump` the transport returns `{bid:"1S"}`, so the fallback answers.
  - "rejects a revoke": with ♥ led and ♥ held, the transport returns a ♠ the bot holds, so the fallback answers.
  - "rejects a card not held", and "accepts a dummy card on dummy's turn" (the transport returns one of `context.hand`, which is dummy's).
  - "plays a forced card without asking": one legal card, and neither the transport nor the fallback is called.
  - "falls back on transport error": the transport rejects, and so does `{error:"x"}` and `{message:"Bidding is over"}`.
  - "falls back on timeout": the transport never resolves; use `vi.useFakeTimers()` and advance by `BEN_TIMEOUT_MS`.
- [x] **Step 2: Run** `pnpm test`. Expected: FAIL.
- [x] **Step 3: Implement.** Race the transport against a timer (`options.timeoutMs ?? BEN_TIMEOUT_MS`) and clear the timer afterwards. A bid is accepted only if `isLegalCall(bid, auction, seat)`. A card is accepted only if `validatePlay(context.hand, card, context.ledSuit).legal`. Anything else, including any thrown error, returns the fallback's answer.
- [x] **Step 4: Run** `pnpm test && pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Commit**: `git commit -m "Add a BEN bot that falls back to the built-in bot"`.

### Task 4: Worker proxy `/api/bots/ben`

**Files:**
- Create: `apps/server/src/ben-routes.ts`
- Modify: `apps/server/src/index.ts` (route `path === "/api/bots/ben" || path.startsWith("/api/bots/ben/")` to `benRoute`, beside the `/api/deals/` route)
- Modify: `apps/server/src/env.d.ts` (`BEN_API_URL?: string` and `BEN_API_KEY?: string`, both documented as Worker secrets) and `apps/server/vitest.config.ts` (blank both)
- Test: `apps/server/src/ben-routes.test.ts`. Follow `bot-results.test.ts` for a signed-in request and `deal-routes.test.ts` for migrations. Stub upstream with `vi.spyOn(globalThis, "fetch")`.

**Interfaces:**
- Produces:
  - `export async function benRoute(request: Request, env: Env): Promise<Response>`
  - `GET /api/bots/ben` answers `200 {available: boolean}`; `available` is true when `BEN_API_URL` is set.
  - `GET /api/bots/ben/{bid|lead|play}?…` answers `200 {bid?: string, card?: string, message?: string}`. Errors: `401 {error:"unauthenticated"}`, `404` for an unknown endpoint, `405` for a method other than GET, `429 {error:"too-many-requests"}`, `503 {error:"ben-unavailable"}`, `502 {error:"ben-failed"}`.

- [x] **Step 1: Write failing tests**
  - "reports availability" with and without `BEN_API_URL`.
  - "requires sign-in" (401) and "answers 503 without BEN_API_URL".
  - "forwards only allowed params": the upstream URL is `${BEN_API_URL}/play`; its query holds exactly the allowlist `hand, dummy, seat, dealer, vul, ctx, played, ourSystem, theirSystem`, and an extra `user=x` is dropped. The header `X-ContractPlay-Key` equals `BEN_API_KEY`.
  - "refuses oversized values": a param longer than 400 characters is a 400 and is not forwarded. (The longest real one is an auction.)
  - "returns only bid/card/message": upstream `{card:"S3",who:"x",samples:[…]}` gives `{card:"S3"}`.
  - "maps upstream failure to 502": upstream 400, a 200 with `{error}`, a thrown error, or a non-JSON body.
  - "rate-limits per account": the request after `BEN_REQUESTS_PER_HOUR` (exported, 1,500) gets 429. Seed the count in the database instead of looping.
- [x] **Step 2: Run** `pnpm --filter @contractplay/server test`. Expected: FAIL.
- [x] **Step 3: Implement.** Use `authenticatedAccount` from `auth.ts`. For the rate limit, call `new AuthStore(env.DB).admitAuthAttempt(await hash(\`ben:${account.id}\`), Date.now(), HOUR, BEN_REQUESTS_PER_HOUR)`, as `rateAllowed` in `deal-routes.ts` does. Make the upstream call with `redirect: "manual"`, the key header and `AbortSignal.timeout(7000)`.
- [x] **Step 4: Run** `pnpm --filter @contractplay/server test`. Expected: PASS.
- [x] **Step 5: Commit**: `git commit -m "Proxy BEN engine requests for signed-in players"`.

### Task 5: Solo "Custom bots play with" setting

**Files:**
- Create: `apps/client/src/benBots.tsx` (built as one file with the transport and the setting's control)
- Modify: `apps/client/src/soloSetup.ts` (`SoloSetup.customEngine: "built-in" | "ben"`, default `"built-in"`, read with `pick`)
- Modify: `apps/client/src/App.tsx` (state and save effect; the select beside "Bot skill", inside the `castHasCustom` fields; the bot turn in `decide`) and `apps/client/src/online/Lobby.tsx` (the same select in the **Me and bots** fields)
- Modify: `apps/client/src/table/labels.tsx` (`customEngineOptions`, beside `botEngineOptions`)
- Modify: `apps/client/src/mocks/scenarios.ts` (new screen `solo-settings-ben` beside `solo-settings`), `apps/client/src/mocks/Previews.test.tsx`, and the README's preview table and count
- Test: `apps/client/src/soloSetup.test.ts`, `apps/client/src/benBots.test.tsx`, `apps/client/src/App.ben.test.tsx`, `apps/client/src/online/Lobby.test.tsx`

**Interfaces:**
- Consumes: `createBenBot`, `BenTransport` (Task 3); the proxy (Task 4).
- Produces:
  - `export function benTransport(options?: { baseUrl?: string; fetcher?: typeof fetch; now?: () => number }): BenTransport`. It GETs `/api/bots/ben/${endpoint}?${new URLSearchParams(params)}` with `credentials: "same-origin"` and rejects on a non-OK response. After two failures in a row it rejects at once for 60 s. A success resets the count. The app keeps one instance, because a bot is created anew for each turn.
  - `export async function benAvailable(baseUrl?: string, fetcher?: typeof fetch): Promise<boolean>`. It returns false on any error.
- UI copy:
  - select label "Custom bots play with"
  - options "Built-in" and "BEN (beta)" (a longer name is cut off on iPad)
  - helper text when BEN is chosen: "BEN, a neural-network bridge engine, bids and plays for your custom bots over the internet. BEN also suggests bids and cards. Built-in bots explain calls and step in if BEN is unavailable."

- [x] **Step 1: Write failing tests**
  - `soloSetup`: `customEngine:"ben"` survives saving and loading, and a missing or garbage value loads as `"built-in"`.
  - `benTransport`: it builds `/api/bots/ben/play?hand=…`, rejects on a 503, and "rests after two failures": the third call within 60 s rejects without fetching, and the first one after that fetches again. A request the bot has stopped waiting for counts as a failure.
  - `App.test.tsx`:
    - The select is hidden when `benAvailable` is false or no one is signed in, and shown otherwise.
    - A custom bot's turn asks BEN; a character's turn does not; MiniBridge and benchmark practice do not.
    - With BEN chosen and a transport that rejects, the bots still finish the auction.
  - `Lobby.test.tsx`: the select is shown and hidden the same way.
  - `Previews.test.tsx`: `solo-settings-ben` shows the select with BEN chosen and the helper text.
- [x] **Step 2: Run** `pnpm test`. Expected: FAIL.
- [x] **Step 3: Implement** the transport, the setup field, the availability check (once, alongside `currentAccount()`), the bot selection and the preview screen. In `decide`, the fallback is the call the turn makes today: `askBot` when `settings.engine === "sim"`, otherwise `createBot(config)`.
- [x] **Step 4: Run** `pnpm test && pnpm typecheck && pnpm lint`. Expected: PASS. Then look at the new preview at iPad and phone sizes with `pnpm web:dev`.
- [x] **Step 5: Commit**: `git commit -m "Let solo players choose the BEN engine for custom bots"`.

### Task 6: Hosting, runbook and docs

**Hosting (2026-12-31): the owner chose their own Ubuntu machine over a rented server.** How it is set up, and its measured speed, are in [Running the BEN service](../../ben-bot-service.md). The earlier proposal: a rented VM: 64-bit Intel/AMD, 4 processors, 20 GB of disk, and 8 GB of memory. 4 GB should also work for one BEN process, which peaked at 2.4 GB, but leaves little room. The full BEN image is Intel/AMD only. The Vektr64 box is not suitable: its 4 cores and 7.8 GB already serve the chess bot and other services, and it normally swaps.

**Files:**
- Create: `docs/ben-bot-service.md`
- Modify: `README.md` (the bots section, and credits next to the `bridge-dds` license line), `CHANGES.md` with a version bump, `TODO.md`, `docs/platform-delivery.md` (secrets list)

- [x] **Step 1: Write `docs/ben-bot-service.md`.** It covers:
  1. The pinned BEN version and the GPL-3.0 note: it runs unmodified as a separate service and is not distributed with ContractPlay.
  2. Running it: the image `ghcr.io/lorserker/ben-play:0.9.0.10` (2.1 GB to download, API only) or `gameapi.py` in Python 3.12 on Ubuntu 22.04 or newer. Listen on `127.0.0.1:8085` only, with `--allowed-hosts <public host> --nolimit True --record False`, and restart it automatically. Set a memory limit, and allow it a minute to start.
  3. An HTTPS reverse proxy with its own hostname (for example Caddy) that refuses requests without the right `X-ContractPlay-Key`, and a health check on `/`. Only HTTPS and SSH are open on the VM.
  4. `wrangler secret put BEN_API_URL` and `wrangler secret put BEN_API_KEY`.
  5. How to verify: `curl` a sample `/bid` with and without the key, then play a solo hand with BEN chosen while signed in.
  6. Updating BEN: read its release notes, repeat the contract checks above, then change the pinned version.
  7. Removing BEN: delete `BEN_API_URL`, and the setting disappears.
- [x] **Step 2: Update** the README, `CHANGES.md`, `docs/platform-delivery.md` and `TODO.md` (keep the follow-ups open).
- [x] **Step 3: Run** `pnpm test`. Expected: PASS. README screenshots do not change: the bidding and play mocks don't show the setting.
- [x] **Step 4: Commit**: `git commit -m "Document running the BEN engine service"`.

## Online tables (0.1.89)

- **A bot seat can be BEN.** The seat picker lists **BEN (beta)**; the seat is stored as an Expert bot with `ben: { owner }`, and views say only `ben: true`. An older page shows it as an Expert bot, so the protocol version stays.
- **Only a signed-in player can seat BEN**, where `BEN_API_URL` is set, and not in MiniBridge. Anyone at the table then plays with it. Requests count for the account of the player who seated it, within the same 1,500 an hour as solo.
- **The table's Durable Object asks BEN itself**, on the bot's own turn. The fetch lets other events in, so the answer is applied only if it is still the same turn (`sameTurn`). A take-back or an abandoned hand drops the request at once; a mere change of setting doesn't.
- **An Expert takes over** when BEN fails, answers something illegal or takes more than 12 seconds. After two failures in a row the table leaves BEN alone for a minute (`benRest`, shared with solo; the table stores the count, so it survives hibernation).
- **Auto play, stand-ins and the bot that replaces a leaver stay built-in.** Dummy goes with declarer, as in solo. Benchmark tables seat BEN by its own profile (0.1.92, below).
- Not tried: BEN as a person's partner, and several tables asking one BEN at once.

## Open questions

- In a rubber, BEN bids as if each deal stood alone: the contract above has no way to tell it about a part score.

## Follow-ups (not in this plan)

- ~~A BEN benchmark profile~~: built in 0.1.92. The rules (no substitutes, people first, a longer wait) are in [platform delivery](../../platform-delivery.md#ben-bots). A 2/1 BEN profile can be added in `/admin`.
- Showing BEN's own `explanation` of a bid in the call explanations.
