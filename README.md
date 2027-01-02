**[▶ Watch the ContractPlay videos on YouTube](https://www.youtube.com/playlist?list=PLfWmu-mK5F5w)**: tutorials, bot replays and how the bots think.

> ## 🔍 UI previews: every major screen without playing a hand
>
> Open **[`#/mocks`](https://contractplay.niuk.workers.dev/#/mocks)** on the live site, or `http://localhost:5173/#/mocks` after `pnpm web:dev` (`http://localhost:8787/#/mocks` after `pnpm server:dev`). One screen fills the window at a time, so you see the layout exactly as players do.
>
> | # | Screen | # | Screen |
> |---|---|---|---|
> | 1 | Lobby | 19 | Solo: declaring against bots |
> | 2 | Seating | 20 | Solo: dummy playing for a bot declarer |
> | 3 | Auction: your call | 21 | Solo: auto play |
> | 4 | Auction with hints | 22 | Solo: claiming |
> | 5 | Declaring 4♠ with dummy | 23 | Solo: game menu |
> | 6 | Dummy playing for a bot declarer | 24 | Solo: settings |
> | 7 | Defending, dummy on your left | 25 | Solo: recent hands |
> | 8 | Defending, dummy on your right | 26 | Solo: hand result with scorecard |
> | 9 | Card queued | 27 | Solo: rubber won |
> | 10 | Game menu | 28 | Solo: reviewing a saved hand |
> | 11 | Auto play | 29 | Solo: result against the field |
> | 12 | Claim waiting on you | 30 | Solo: viewing the original play |
> | 13 | Hand result | 31 | Solo: replayed deal |
> | 14 | Scores | 32 | Solo: replay result |
> | 15 | Rubber won | 33 | Online: replay result |
> | 16 | Online: duplicate session progress | 34 | Email sign-in |
> | 17 | Solo: new deal | 35 | Email link sent |
> | 18 | Solo: your call against bots | 36 | Online: waiting for the next deal |
> |  |  | 37 | Solo: your characters |
> |  |  | 38 | Open tables: a bot benchmark to watch |
> |  |  | 39 | Watching a bot benchmark table |
> |  |  | 40 | Auction: checking a call before making it |
> | 41 | Solo: MiniBridge play | 42 | Lobby: What’s new |
> | 43 | Lobby: Update available | 44 | Ask about the opening lead |
> | 45 | Explain partner’s carding | 46 | Read the private explanation |
> | 47 | Expert replay options | 48 | Expert auction |
> | 49 | Previous result | 50 | Solo: Scores |
> | 51 | Online: settings | 52 | Online: swap seats with partner |
> | 53 | Online: partner asks to swap seats | 54 | Lobby: Expert bots |
> | 55 | Online: watching a replay | 56 | Call: before you join |
> | 57 | Call: talking during play | 58 | Call: menu |
> | 59 | Call: connection and microphone problems | 60 | Call: hand result |
> | 61 | Call: paused by an admin | 62 | Call: monthly limit reached |
> | 63 | Admin: Calls | 64 | Solo: BEN bots |
> | 65 | Seating with BEN bots | 66 | Lobby: BEN bots |
> | 67 | Playing with BEN partners |  |  |
>
> - **Return to mock 1** with the leftmost button (|‹) or press **Home**, even with the bar hidden.
> - **Step through:** the ‹ and › buttons in the bar at the bottom, the ← and → keys, or Space (Shift+Space goes back). Moving forward from the last screen returns to screen 1.
> - **Jump to a screen:** the picker in the bar groups the screens by what they show: lobby, seating and sign-in; bidding; card play; menus, claims and auto play; results and scoring; reviewing hands; and voice calls. The address changes to `#/mocks/N`, so any screen can be bookmarked or linked directly, for example [`#/mocks/7`](https://contractplay.niuk.workers.dev/#/mocks/7).
> - **Inspect without the bar:** × hides it; the small `N/67` button brings it back. **Exit** returns to the app.
> - **Nothing is played or saved:** table and lobby clicks do not contact the server, and preview names, hints, and hand history stay out of browser storage. The email form advances only to its mock confirmation; it never sends a message.
> - **Always current:** each online table and lobby screen is built from a real table state and drawn by the real `Lobby` and `OnlineTable` components; screens 34–35 use the real email sign-in form with a mock request, and the solo screens (17–32, 41, 50 and 64) open the real solo app on a fixed hand with bots, forced cards, and queued cards held still; screen 33 is the online table after a replayed hand, screen 36 an online result waiting for everyone to be ready, screen 37 the solo app's editor for your own characters, and screens 38–39 a bot benchmark table in Open tables and as a read-only observer sees it (both as an admin sees them, with **Stop** to end the run, and screen 38 with the **Admin** link in the top row). Voice calls (56–62, and **Join call** on the other online tables) use a stand-in that never opens your microphone, and screen 63 is the admin **Calls** tab on made-up figures. Layout and component changes appear in the previews automatically. `apps/client/src/mocks/Previews.test.tsx` checks that every screen still reaches its state (for example, that dummy is on your left in screen 7), so a change that breaks one fails `pnpm test`.
> - **Adding a screen:** add an entry to `previewScreens` in [`apps/client/src/mocks/scenarios.ts`](apps/client/src/mocks/scenarios.ts) and its expectation in `Previews.test.tsx`.

<p align="center">
  <img src="docs/contractplay-logo.svg" alt="ContractPlay — play, learn, and review contract bridge" width="520" />
</p>

<h1 align="center">ContractPlay</h1>

<p align="center">Play, learn, and review contract bridge.</p>

<p align="center">
  <img src="docs/screenshots/bidding.png" alt="Solo bidding against bots, with Solo and Hand 2 in the status card: partner's 1♠ and East's pass around the bidding box, with South’s hand along the bottom and contract points with games won opposite Hints" width="49%" />
  <img src="docs/screenshots/play.png" alt="Card play: the contract, trick count, Solo and Hand 2 in the status card, dummy across the table, a highlighted defender’s card in the current trick, the last trick beside the winner’s place and contract points with games won at left" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/hints.png" alt="Hints switched on for Solo, Hand 2: a HINTS badge beside your seat, high-card points, the suggested bid with its reason, partner’s opening bid explained and contract points with games won at left" width="49%" />
</p>

---

## Status

Select **ContractPlay** to read recent release highlights. The **What’s new** badge clears once you open About on this device. The web lobby also checks for updates when you return to the tab and every 15 minutes while visible.

**Recent hands → Repeated hands** appears when you have played the same deal twice in the same seat, mode and dealer position. It compares your side’s score with the preceding attempt in IMPs at the newer vulnerability. See the last 30 days, all repeats, roles and assistance labels. Older hands may have unknown assistance. These comparisons are private and have no direct effect on ratings.

**Human rating adjustments** apply individually to online rubber results. The first two hinted decisions per deal are free. With more than two, each phase (bidding or play) with Hints on for at least 80% of meaningful choices reduces the deal’s weight by 25 percentage points. An AutoPlay decision gives the deal zero weight for a rating gain unless you started with 5 HCP or less; it never softens a rating loss, where only the Hints reduction applies. Forced cards and bid explanations are free. Your average weight across scored deals scales gains, losses and changes in uncertainty. A rubber whose applied weight is zero adds no rated session. Open ⓘ on the Human leaderboard for the rules.

MiniBridge is available in solo play and multiplayer tables. HCP and the declaring side are calculated automatically; a simple contract policy selects level and strain, then card play and scoring follow the usual bridge rules. Solo single-deal play alternates the dealer between N-S and E-W while keeping the player's chosen seat fixed. Duplicate sessions continue to use auctions.

From a completed solo or online score panel, choose **Replay**, then **Play it yourself** or **Watch Expert bots**. With Expert bots, watch all four seats replay the original contract or rebid the same deal. After a rebid, review the calls and choose **Play Expert contract** or **Back to result**. A passed-out auction ends without play. MiniBridge goes straight to the original contract. Use **Prev** and **Next** for one card at a time or **Auto-play** and **Pause** for continuous play. When replaying the original contract, compare declarer’s tricks at the end. **Back to result** returns without changing scores or recording an attempt. A new online deal ends the replay.

**Play it yourself**, or **Play this deal again** in Recent hands, starts another attempt on the same deal. The new result compares against earlier attempts and is kept in Recent hands, but does not count toward the rubber or your results with named bots; **Next deal** then continues the rubber. MiniBridge keeps the original declarer and contract.

At an online table, **Play it yourself** replays the finished hand with bots in the other three seats; the table's own bots keep theirs, and an Expert sits in for each other person. Everyone else at the table watches it live with all four hands face up, and can go **Back to result** or confirm they are **Ready** at any time. One player replays at a time. The next deal waits for the player replaying, who can choose **Stop replay** in the menu. The replay changes no score, rating, saved hand or deal archive. Imported and invalidated hands cannot be replayed this way.

Deal replays are offered once every four hands in solo play and at online tables outside duplicate sessions. The server chooses from deals first played at least 24 hours earlier and rotates through eligible deals by least-recently-replayed time, reducing repeated replays across the whole archive. Solo and online keep separate pools: online tables replay only deals first dealt at an online table, and solo only deals first played in solo. A replayed hand shows when the deal was first played and that you may have played it before; once the hand ends, the result is set against the deal's earlier results, with a headline in IMPs against the average (the Butler datum), an `Original:` line (contract, declarer, tricks, North-South score and date), and a note when earlier results were rescored at your vulnerability. When no replay is available, or the archive cannot be reached, a fresh hand is dealt as usual. The archive is anonymous: it keeps only the deal, its auction and play, and the result, with no names, account or player ids, or table ids, and it holds finished hands only (from online tables and from solo hands against bots, never ones played at a manual table, imported, in a board set, or played again by choice). It needs the `0003_deal_archive.sql` and `0008_replay_rotation.sql` D1 migrations; see [the deployment runbook](docs/platform-delivery.md).

Email magic-link sign-in, account seat recovery, and account-owned hand history (online hands and dealt solo hands) are implemented and tested. Live magic-link delivery has been verified. The online deployment opens on the account-gated lobby, whose **Play** panel starts a game against bots on this device (**Me and bots**) or an online table (**With other people**). Cross-device seat recovery and archive sync still need live verification. See the [deployment runbook](docs/platform-delivery.md#email-sign-in-prerequisites). Bot benchmark code now includes scheduled duplicate jobs, versioned Glicko-2 ratings, a public leaderboard that labels each bot with its bidding style, since SAYC and 2/1 profiles are rated in separate cohorts (its top bots shown in the lobby's Bot leaderboard panel, open by default), generated-deal replay, isolated play against a selected profile, and an allowlisted benchmark operations section at `/admin`. Migration `0006_bot_benchmarks.sql` and the production admin allowlist are in place and the scheduler is deployed (2026-11-26); live verification of complete rounds, replays, and ratings is in progress. Sign-up is by invitation for now: a new address waits until an admin approves it on `/admin`, where admins also manage admin rights and blocked addresses (migration `0007_admin_accounts.sql`). Every `/admin` section and `/api/admin/*` route needs a signed-in admin.

The **Human leaderboard** at `#/players` is linked from the lobby. It gives each authenticated player one running Glicko-2 rating for eligible completed online rubbers, with ranked and provisional lists and session counts. Click a player to see how rating and RD work and review up to 100 recorded results with opponents and rating/RD before and after each session. Players appear under their public account display name; finished sessions from before rollout are not backfilled. Apply migrations `0012_human_player_ratings.sql` and `0013_public_player_rating_ids.sql` before deploying; see the [deployment runbook](docs/platform-delivery.md#human-player-leaderboard).

Players can open **Feedback** from the solo or online game menu to report an app bug, a bidding or play concern, or an enhancement request. The form captures a table screenshot when available and includes diagnostic game state such as the table, hand or board number, auction, current turn and trick, and a PBN deal when the client has access to the full deal. Players can review or remove the screenshot before sending, and may optionally add an email address for follow-up. Reports and contact addresses are private to admins in the **Feedback** section of `/admin`, where admins can review reports, edit titles and descriptions, or delete reports. Active online reports include only visible hands; revealed deals can include all four hands. See the [resolved feedback log](FEEDBACK.md) for past fixes and decisions. When processing a report, use the local `process-feedback` skill for evidence-based triage, action plans, and reporter replies when that skill is available. Apply `0009_feedback.sql`, `0010_feedback_bridge_issue.sql`, and `0011_feedback_contact_email.sql` before deploying the feedback feature and its additional categories.

ContractPlay currently provides a responsive browser table for local deals, configurable bots, PBN import/export, autosaved play, take-back, named hand history and review, hints, and online tables. Solo and online tables share one game menu (☰, top left, above the full-screen button and a ↻ **Reload page** button that reconnects and fetches the latest without the browser's refresh and keeps your game; it is not Take back; the status card with the contract and tricks is top right): Claim and **Auto play this hand**, which lets a bot make your calls and play your cards until the deal ends (in the auction or the play), then gives them back. **Take back** has its own button beside the menu (↶), dimmed when there is nothing to take back: it undoes your last call or card; at online tables with two or more people, calls are final once the opening lead is made. The auto-play banner sits clear of every hand (top left, under the menu), can be dragged anywhere on the table, and has **Stop auto play**. Rubber tables, solo and online, add **Scores**, which opens the rubber scorecard at any time; both menus include **Settings** for card layout, one-tap bidding, and bidding history order. Choose whether each player's newest bid or earliest bid sits nearest their name; the choice is remembered in this browser. Solo also adds Recent hands (review, export, and PBN import), About, and Deal a new hand; online tables add **Recent hands** too. There is no Redo. Each saved hand is named after the cards you were dealt: each suit's letter followed by its cards from the ace down (T for ten), suits in the order spades, hearts, clubs, diamonds, joined by underscores, for example `SKT9_HKQJ32_CA2_D543`; a void is its letter alone (`H`). Against bots and online it is your seat's hand, otherwise South's, and a repeat of a hand already in the list gets `_2`, `_3`, and so on. Hands saved earlier keep their old names. A card that is your only legal play (a singleton in the led suit, or your last card) is played for you after a short pause; turn this off with "Play forced cards automatically" in the deal settings. You can claim the remaining tricks on your turn, either all of them or a number: against robots they check the claim with an exact search, online every human opponent must accept it, and a claimed hand is saved, reviewed, and exported to PBN with its result. While another player is to act you can click one of your cards (or dummy's, if you control it) to queue it; it plays half a second after your turn starts if still legal. Tap the queued card again before your turn or tap empty table space before it plays to cancel. Tapping another queueable card replaces your choice. Seats whose cards you cannot see show one card back per card held, during card play. Dummy and the face-up hands at the end of a deal are laid out by suit either way. The **Last trick** badge, with the card that won it, lies on the table beside the winner's place in the trick; click it at any time during play to show the most recent completed trick in the middle, including while another trick is in progress. Hide it to return to the current trick. Click any call at a seat to see what it means, with or without Hints. With the Hints switch on, the table also shows your high-card points and the suggested call or card with a reason.

Windows and macOS desktop builds are on hold and will probably be deprecated in favour of the web app: CI no longer builds them and they get no new work, though the tag-triggered release workflow still exists. iOS and iPadOS are paused too: the Tauri host still supports them, but CI no longer builds them (see the [platform delivery guide](docs/platform-delivery.md) to resume). The web app and online tables are deployed together to Cloudflare at https://contractplay.niuk.workers.dev. The old GitHub Pages copy has no online entry and is no longer updated. Signed and physical-device builds remain pending their documented setup steps, and `bridge.romaniuk.us` is not set up. Voice calls at online tables are built but not switched on yet; video remains planned. See the [platform delivery guide](docs/platform-delivery.md), [roadmap](TODO.md), and [change history](CHANGES.md).

## Rubber hand limit

Choose **Maximum hands per rubber** before starting a solo rubber or creating an online table. Change it in **Menu → Settings**. At an online table, any seated player can apply a limit directly before the first deal or between rubbers. During a rubber, any seated player can propose a change, and every other seated human must approve. Select **Review hand limit proposal** to vote. Play continues under the existing limit until everyone agrees. A decline, a change of seated players, or reaching the proposed limit cancels the vote. A new limit must allow at least one more deal beyond those already counted.

When two humans are partners at an online table, they keep their seats from hand to hand. Either partner can choose **Swap seats with partner** in the game menu between hands, or while declaring once dummy is face up. These are the only times a swap shows nobody hidden cards. The seats change only if the other accepts. Seats stay fixed at duplicate-session and benchmark tables.

The last line of the top-right status card names the mode: the online table's name with a green dot, **Solo** (**All seats** without bots, **Deal again** for a saved deal), **Practice**, **Review**, **Expert replay**, **Replay** or **Watching**. A dark frame around the screen means you are looking back at a hand or, thinner, watching one. The same line shows the current hand in this rubber, for example **Hand 5 of 12** or **Hand 5** for unlimited play. Unlimited is the default. With a limit (1–100), passed-out deals count and invalidated hands are excluded. Winning a second game by the last deal earns the usual rubber bonus. Otherwise, the only side with a game earns 300 points and the only side with a current part-score earns 100. Both bonuses can go to the same side. The higher total wins, with equal totals a draw.

## Project structure

```text
apps/client/          React and Vite browser client
apps/server/          Cloudflare Worker that serves the client and runs online tables
apps/client/src-tauri/ Tauri host for desktop (and iOS/iPadOS, paused)
packages/core/        Platform-neutral cards, rules, and game state
packages/pbn/         PBN parser, serializer, and diagnostics
packages/persistence/ Versioned local game storage
packages/bots/        Bidding and card-play strategies
packages/protocol/    Messages shared by the client and the online service
packages/table/       Online table rules: seats, host, presence, scoring totals
docs/superpowers/     Feature plans and specifications
```

The core package owns legal actions and immutable game transitions. PBN, persistence, bots, and the client build on its shared types and APIs.

## Bots

Choose Beginner, Intermediate, Advanced, or Expert play, and configure SAYC or 2/1 bidding. All levels share one set of partnership agreements: opening bids, notrump structures, strong 2♣ and weak twos, major-suit raises with Jacoby 2NT, fourth suit, Blackwood, and game-forcing 2/1 sequences, with answers to partner's doubles, overcalls, and forcing bids. Beginner bids constructively and does not start competitive action. Intermediate adds overcalls, takeout doubles, preempts, and action over the opponents' preempts and 1NT. Advanced adds balancing, reopening doubles, and light third- and fourth-seat openings, and in the play draws trumps, ruffs, and plays third hand high. Expert adds Gerber, splinters, Reverse Drury, and Lebensohl, and in the play cashes established winners and protects them when discarding. Bots use standard technique and do not see hidden hands, so they still make mistakes; rarer conventions and advanced card play such as squeezes and endplays are not covered. In solo, **Expert bots** is **Simulation (stronger)** by default. Expert bots read the auction for the opening lead, then choose each card by dealing 20 layouts of the unseen cards that fit the auction and the play. They solve each layout double dummy in a background worker and play the card that makes or beats the contract most often. In the auction they deal the other hands the same way before passing partner's part-score or game, and bid game or slam when it pays on average. When the opponents have bid over their side, they compare passing, doubling and bidding on the same way, finishing the auction on each layout and allowing for the vulnerability. With an Expert partner, or with you, they play key-card Blackwood (1430): 4NT asks for the four aces and the trump king, and the next step can ask for the trump queen. They still see only their own cards and dummy. Switch it to **Rules** for the rule-based play. Weaker bots always use the rules. At online tables, Expert bots play by the rules with three additions: in the last five tricks they solve the layouts of the unseen cards the play still allows, they play key-card Blackwood with an Expert partner or a person, and they never pass a call their system makes forcing. Benchmark tables use the same bots since ladder version 2 (`contractplay-bots-v2`); practising a benchmark deal gives you the bots that played it.

Bot aggressiveness (Conservative, Normal, or Aggressive) sits beside skill and bidding style, in solo settings and when creating an online table. Normal is each skill level's own rules. Aggressive bots open light two-suiters by the Rule of 20, overcall a good five-card suit on 7–10 points, and compete one more level (to the three level) in a found fit; in the play the defenders cash the ace from A-K against a suit contract and second hand wins the trick when it can. Conservative bots pass openings under 12 points, preempts without two of the top three honors, overcalls under 10 points (12 at the two level), takeout doubles under 13, and three-level competitive raises under 8, but never pass a forcing call; in the play second hand plays low and the defenders lead against a suit contract from a sequence or a suit without the ace or king. Hints always follow Normal.

Solo also has a cast of twelve named bots, one for each skill level and temperament: Timid Tess, Rookie Ray and Eager Eddie (Beginner); Careful Cora, Weekly Will and Wild Wes (Intermediate); Steady Sam, Polished Pia and Bold Bea (Advanced); Patient Pat, Sharp Kim and Daring Dex (Expert), each Conservative, Normal and Aggressive in that order. Pick your **Partner**, **Left opponent** and **Right opponent** from the cast in the lobby's Play panel or solo Settings, or leave a seat on **Custom bot** to set its skill and aggressiveness yourself (those two choices show only while a seat is custom). Each chosen bot gets a one-line description under the picks and its name beside its seat at the table, so you can get to know them and pick favourites. All of them play the bidding style you choose. Every hand you finish with a named bot at the table counts towards your record with it: together with your partner, and against each opponent. The picks show it ("14 hands together, +230 a hand"; "16 hands against, +317 a hand"). In Recent hands, **Your partners** lists every partner you've played with, most-played first, with hands played, your average score a hand (in duplicate points), and how many contracts you made when your side declared; **Your opponents** lists every opponent you've met, most-met first, with hands against and your average score a hand against them. Hands at online tables count too, whenever a named bot sits there with you (your partner and opponents are whoever sat in those seats; people and table bots just don't get a record). The record is kept in the browser, apart from the recent-hands list, so it keeps growing (up to 2,000 hands); taking a finished hand back and finishing it again replaces its result. When you're signed in, it is also saved to your account and brought to each device you sign in on, with the online hand history: when the lobby opens, when you join a table, and when Recent hands opens. Results recorded before you signed in join the first account that syncs on that device. The account keeps them as personal records only, never ranked or shared; it needs the `0004_bot_results.sql` D1 migration (see [the deployment runbook](docs/platform-delivery.md)). You can also make your own characters, up to 12: under the picks, **Your characters** has **New character**, and each of yours has **Edit** and **Delete**. A character has a name (up to 24 characters), a short description, a skill, and a setting on each of six dials: **Openings** (Sound, By the book, Light), **Competing** (Sells out, By the book, Pushes), **Preempts** (Sound, By the book, Wild), **Penalty doubles** (Rarely, By the book, Often), **Leads** (Passive, By the book, Attacking) and **Second hand** (Low, By the book, High); the editor says what each setting does, and a new character can start from a preset or a copy of any cast member. Your characters appear in the pickers under **Your characters** and get records with and against them like the cast. Changing a character's skill or a dial keeps its record, which then notes "edited since some of these hands"; a deleted character's results stay under its last name, marked "(deleted)". Characters are kept in the browser and, when you're signed in, on your account (they sync with your results and need the `0005_bot_characters.sql` migration); the character list is private. Between hands, you can seat one in an online bot seat. Everyone sees the seated bot's name and non-standard dials; it keeps the skill and dials it had when seated, and only its owner records results with or against it.

Hints are off by default. They turn off after the next call or card, whoever makes the play. By default, suggestions are the Expert bot's choice in the selected bidding style, based on standard technique and not on seeing all four hands, so they can be wrong. In solo with built-in Expert bots on Simulation, a card hint is the simulated Expert's card. Its reason says how often that card makes or beats the contract on the likely layouts, for example "Makes the contract on 17 of 20 likely layouts of the unseen cards". An opening-lead hint says what the auction points to, for example "Lead partner's suit, hearts." A bid hint is the simulated Expert's call. It gives the call's meaning and, where the bot simulated a game, slam or competitive decision, how the call did on the likely layouts, for example "Makes on 14 of 20 likely layouts (about +3 IMPs a board over Pass)". Such a hint can take a second or more, and longer on slow devices; the table says "Thinking…" until it appears. Bid hints use key-card Blackwood when you and an Expert partner play it. Online hints follow the online Expert bots: the rules, with the endgame solver in the last five tricks, and key-card Blackwood when your partner is an Expert bot. Solo with Expert bots on Rules gives the rules' hints. Call meanings are checked against the bots' own hands. They cover common SAYC and 2/1 situations and fall back to a plain natural description elsewhere. If a host supplies a solver, card hints show its legal recommendations instead.

**BEN bots (beta).** Signed-in players can choose **BEN (beta)** in solo under **Custom bots play with**, and for any bot seat at an online table, so two friends can play against two BEN bots or each have one as partner. [BEN](https://github.com/lorserker/ben) is an open-source engine that uses neural networks. In a 160-board trial on 2026-12-29 it beat the solo Expert by 2.3 IMPs a board (95% interval 1.4 to 3.2). It runs on a separate computer and sees only what the bot in that seat can see. BEN suggests bids and cards when selected for solo custom bots or seated anywhere online. If BEN cannot give a legal suggestion, Hints labels the Expert fallback. Named characters, MiniBridge and call explanations stay with the built-in bots, which also take over any turn BEN doesn't answer within about 12 seconds. Setting up the service: [Running the BEN service](docs/ben-bot-service.md).

### How Expert bots think

Expert bots share one engine, `packages/bots`, but run it in two places. No separate solver server is involved: [DDS](https://github.com/dds-bridge/dds), the double-dummy solver, runs as WebAssembly in the player's browser. Double dummy means solving a deal with all four hands known.

```mermaid
flowchart TB
  subgraph browser["Player's browser"]
    solo["Solo table<br/>(Me and bots)"]
    page["Online table page"]
    subgraph worker["Web Worker: full simulation"]
      belief["Belief state<br/>points and suit lengths<br/>each hidden hand can hold"]
      sampler["Layout sampler<br/>deals 20 layouts that fit"]
      dds["DDS (WebAssembly)<br/>solves each layout"]
      pick["Average the results<br/>and compare with the rules' choice"]
      belief --> sampler --> dds --> pick
    end
    solo -- "own cards, auction, play" --> belief
    pick -- "call, card or hint" --> solo
  end

  subgraph cloud["Cloudflare"]
    edge["Worker<br/>serves the app, routes requests"]
    bench["Benchmark Durable Object<br/>schedules bot matches"]
    subgraph tableobj["Table Durable Object: one per online table"]
      state["Game state and<br/>bot turn alarm"]
      rules["Rules, key cards,<br/>forcing-call guard"]
      endgame["Endgame solver (TypeScript)<br/>last five tricks, 10,000 nodes"]
      state -- "bot's turn" --> rules
      rules -- "card, last five tricks" --> endgame
      rules -- "call or earlier card" --> state
      endgame -- "card" --> state
    end
    edge <--> state
    bench --> state
  end

  page <-- "WebSocket: moves and<br/>that player's view" --> edge

  classDef new fill:#d7f0dd,stroke:#2e7d4f,color:#12331f
  class belief,sampler,dds,pick,rules,endgame new
```

Green boxes are what the [stronger-bots plan](docs/superpowers/plans/2026-12-20-stronger-bots.md) added or extended. Online turns skip the sampler and DDS because the server allows a turn little computing time.

A solo Expert on **Simulation** makes each decision like this. Sampling likely layouts and solving each one is called PIMC (perfect-information Monte Carlo).

```mermaid
flowchart TB
  turn["Bot's turn<br/>sees its own cards, the auction,<br/>the play and dummy once it is down"] --> kind{"Call or card?"}

  kind -- "call" --> rulecall["Rules, key cards and<br/>forcing-call guard pick a call"]
  rulecall --> close{"Game, slam or<br/>competitive choice?"}
  close -- "no" --> makecall["Make the call"]
  close -- "yes" --> simcall["Belief state → 20 layouts whose auction fits<br/>→ DDS solves the contracts compared"]
  simcall --> gain["Switch if another call gains enough<br/>IMPs, else keep the rules' call"] --> makecall

  kind -- "card" --> lead{"Opening lead?"}
  lead -- "yes" --> leadcard["Belief state → 64 layouts<br/>→ lead formula, no DDS"] --> playcard["Play the card"]
  lead -- "no" --> few{"Last five tricks, and<br/>at most 300 layouts left?"}
  few -- "yes" --> exact["Endgame solver<br/>tries every layout"] --> playcard
  few -- "no" --> simcard["Belief state → 20 layouts<br/>→ DDS scores every legal card"]
  simcard --> better["Switch if another card is clearly<br/>better, else keep the rules' card"] --> playcard
```

If the browser solver runs out of time, the bot decides on the layouts solved so far, or by its rules when fewer than half are done. The code is in `belief.ts` (belief state and sampler), `pimc.ts` (cards), `simBid.ts` and `contested.ts` (calls), `dd/` (endgame solver) and `player.ts` (`ONLINE_BOT`, the online settings) in `packages/bots/src`, and in `apps/client/src/bot.worker.ts` (DDS).

## Leads and carding

When playing your hand or dummy as declarer, click a gold-outlined card in the current or last trick. Confirm to ask about that play, or use the **Ask about leads and carding** button (a speech bubble beside Take back, dimmed while the defenders play) for a general question. Their partner replies privately about agreements, including signals and discards. You may close and reopen the question until you play. Bots answer automatically. Under [Law 20F2](https://www.worldbridge.org/wp-content/uploads/2020/02/2017LawsofDuplicateBridge-gender_neutral_1.pdf#page=28), defenders cannot consult partner during play.

## Online tables

Online tables let four people, with bots filling any empty seats, play one table together. They are live at https://contractplay.niuk.workers.dev. To try them locally, run `pnpm server:dev` and open http://localhost:8787.

- **Lobby and guests.** The online deployment opens on the online lobby; sign in with an email magic link to see **Open tables**, then the **Play** panel, then **New duplicate session**. All three start collapsed to their headers (Open tables shows how many tables are open, Play the mode last chosen, and the duplicate session form a small flask marking it as experimental, since sessions have not been tried in a real game yet); click a header to open its table list or form, and again to close it. Play offers (**Me and bots**, which deals a solo hand on this device and resumes one still in progress, or **With other people**, which creates an online table). Solo remembers its opponents, seat, named bots, bot skill, bidding style, and bot aggressiveness, and starts against bots when nothing is saved. A table can be unlisted and then is reachable only by its link, `<address>/#/table/<id>`. Direct table links still support guest play with a display name; the browser keeps a device secret in local storage that the service stores only as a hash. Clearing browser data or switching device loses an unlinked guest seat. A development build without an online service opens solo play directly.
- **Email accounts.** Choose **Sign in or register** to receive a single-use link valid for 15 minutes. Under the email form, a short panel says what ContractPlay is for: following your game over time, with replayed deals compared in IMPs, Auto play to let a bot finish a dull hand, every finished hand kept on your account, and bots with hints that explain calls. Under those points a short tour crossfades through seven screenshots of the table (hints, declaring, the last trick, Auto play, the result with the auction, a replayed deal's IMPs, and the lobby), about four seconds each; it pauses while you hover over it, stays still when your system asks for reduced motion, and a click opens that screen's preview. The screenshots come from the previews: after a visible change to one of them, run `node scripts/capture-sign-in-tour.mjs` against `pnpm web:dev` (see the script for its Playwright setup) to retake them. Open it in the browser you want to sign in; the session lasts 30 days from your last visit to the lobby or an online table, or your last finished solo hand against bots, on that device, and **Sign out** ends only that browser's session. Starting sign-in from an existing guest browser links that guest identity after email verification. Your account name is set when the account is created: the guest name already saved in that browser, or "Player" if there is none. **Change name** next to "Signed in as" in the lobby renames the account (up to 20 characters) on every device; a table you are seated at shows the new name when you next open or rejoin it. Signing into the same account on another device recovers its linked seat. If several linked identities occupy one table, the app asks you to have the host free the extra seat between hands before reopening it. Sign-in requires the deployment setup linked above; the check-email message deliberately does not confirm account existence or mail delivery.
- **Recent hands.** The lobby opens hand history for review and PBN export, grouped by day with the latest day open. Completed online hands are saved when the table page is open at completion, with the seat you played; passed-out hands are not saved. Guests keep all local hands, and signed-in players sync their complete personal archive of online hands and solo hands on dealt or replayed deals across devices, including hands already saved in the current browser. Uploads are unverified personal records and never affect duplicate standings. Solo hands from imported files, board sets and "Play this deal again", unfinished solo play, settings, and the board-set library stay on the device. Network failures keep local history available for a later retry. **Delete** removes only the browser copy; an archived account hand returns on the next sync because server deletion is not implemented.

- **Seats.** Each of the four seats is empty, a person, or a bot at a skill level you choose. A hand needs all four seats filled and at least one person. The first person to sit is the host and can remove a person between hands and rename the table (up to 40 characters): with **Rename** beside **Join** on the tables you host in the lobby's Open tables, at any time, even mid-hand, or with **Rename** beside its name on the seating screen. Everyone at the table and in the lobby sees the new name; any seated person can free an away player's seat between hands. A newcomer can only take an empty seat.
- **Play.** The service shuffles with a cryptographically secure generator and enforces every action with the same rules as the solo app. Each player receives only their own cards, dummy after the opening lead (dummy also sees declarer's cards from then on), and every hand when the hand ends; when Declarer is a bot, a present human partner in dummy controls both declaring-side hands. Someone not seated sees seats and score only. **Claims:** on their turn, whoever controls the hand to act (the declarer for both declaring hands, a defender for their own) can claim "all remaining" or a number of the remaining tricks. Every human opponent must Accept; one Reject cancels it. A robot opponent accepts only when an exact search proves the claim, and rejects if the search cannot finish. The claimer can withdraw. While a claim is pending, play stops and the claimer's hand is shown to the opponents only (not to partner). After a rejection or withdrawal that side cannot claim again until the trick ends, and answers carry the claim's id, so a stale answer is ignored. The accepted claim ends the hand, and the result reads for example "Claimed by South (declarer): 3 of the remaining 4 tricks". Online tables use protocol version 12. At a completed hand, all human participants can vote to invalidate it; the hand remains available for review but contributes no rubber score. Solo invalidation needs only that player. The decision is saved in PBN as `[Invalidated "Yes"]`, and replay result boxes show saved invalidation and other flags. Bots act on the service after about a second. **Scoring:** a new table scores rubber bridge unless its creator chooses running totals. **Bot aggressiveness:** the creator also picks Conservative, Normal, or Aggressive for every bot and stand-in at the table; the lobby lists tables with conservative or aggressive bots. **Named bots:** between hands, any seated player can put a bot in an open seat or change one: a table bot of any skill, which plays at the table's aggressiveness, or one of the twelve named bots, which plays at its own skill and aggressiveness whatever the table's. A named bot's name shows on the seating screen ("Bold Bea · Advanced · Aggressive"), beside its seat during play, on the scorecard, and in the lobby's table list. Stand-ins for away or auto-playing players stay table bots. Hands finished with a named bot count towards your results with and against it, as in solo. You can also seat one of your own characters in a bot seat between hands: everyone sees its name and non-standard dials, the bot keeps the skill and dials it had when seated, and only its owner records results with or against that character. At a rubber table the dealer rotates from North, vulnerability follows games won, each played hand goes on the rubber scorecard (passed-out and cancelled hands score nothing), and the deal after a won rubber starts a new one. **Scorecard:** at the end of every hand, solo and online, the result shows a paper-style bridge pad. The two partnerships sit either side of a vertical divider, headed "We" and "They" against bots or by the players' names online. Bonuses, overtricks, and penalties go above the line, written upwards; trick points go below it, game by game. Each won game closes with a dotted line and an arrow towards the side that won it, and a **Total** row sits under a double rule. Underneath, the last hand's points are explained line by line (contract points, overtricks, the insult, slam bonus, undertricks, honors, the game won, and the 700 or 500 rubber bonus). When a side wins the rubber, the card heads with the result and final score and offers **Deal a new rubber**, **Back to lobby**, and **Leave the table** online, or **Play another rubber** and **Online tables** solo; **Close** puts it away to see the cards. **Scores** in the game menu opens it at any time, and the seating screen shows it between hands. A running-totals table (and any table made before rubber scoring) keeps board-style dealer and vulnerability rotation and credits each hand's points to the side that scored them.
- **Previous result.** During the next online auction or play, choose **☰ → Previous result** to check the last hand privately, including a pass-out. Play continues and the panel shows whose turn it is. Press Escape or **Back to the table** to close it. The option appears only if this table stayed open from the previous result. After a reload, use **Recent hands** in the lobby for saved deals.
- **Hand result.** When a hand ends, all 52 cards stay on the table face-up at their seats, each hand with its high-card points and that seat's calls from the auction, newest first (click a call for its meaning), and the contract, outcome, score, table totals, and **Deal** sit in the middle. Online, **Deal** confirms you are ready: the next hand is dealt once every seated person who is present has confirmed (the button shows who it is still waiting for), so nobody's look at the result is cut short; bots, away players, and seats a bot is standing in for are not waited for. Each new hand, solo and online, opens with a short shuffle and deal on the felt (skipped when reduced motion is requested). Online, **Seating** in the game menu (≡) switches to the seat controls at any time: seats, bots and skill levels change between hands, and mid-hand the seats are shown read-only. **Back to the table** returns to the hand in play or the finished hand, and a new deal brings the table back by itself. Solo hands end the same way, around the solo score panel.
- **Away players.** The seat waits. Another seated player can hand it to an Expert bot, and the player takes it back on return. The host can hand a present but idle player to a bot after two minutes.
- **Admin.** Admins open `/admin` from the **Admin** link in the lobby's top row. It shows one box at a time, chosen with tabs (**Players**, **Online tables**, **Profiles**, **Cohorts**, **Jobs**); the address keeps the tab (`/admin#jobs`), and the Players tab counts new players waiting. **Players** lists new players waiting for approval (**Approve** emails a sign-in link, **Deny** emails a refusal, **Block** turns the address away), every account with **Make admin** / **Remove admin**, and the blocked addresses. **Online tables** lists listed and unlisted tables and removes one. **Profiles**, **Cohorts** (with private PBN board sets) and **Jobs** are the bot benchmark operations. Admins named in the `BENCHMARK_ADMIN_ACCOUNT_IDS` Worker secret are bootstrap admins and can't be removed from the page; nobody can remove their own admin rights or block themselves. The page and its `/api/admin/*` API answer only signed-in admins.
- **Planned online:** additional permissions, table invitations, chat, and voice or video.
- **Checking a call before making it.** In the bidding box, solo and online, a first tap picks a call: it is ringed and what it would tell partner shows under the box (beside it on a phone held sideways). A second tap on it, or **Bid 2♠** (**Pass**, **Double**, **Redouble**), makes the call; tapping another call moves the pick, and Escape or a tap elsewhere clears it. The meaning comes from the public auction alone, so it never gives anything away. In **Settings** in the game menu (≡), turn **Bid with one tap** on to make calls with a single tap, or off to confirm each call. The browser remembers the choice. **Lay cards in a line** is in the same Settings panel.
- **Hints.** Everyone at the table sees a HINTS badge beside each human using hints. Suggestions stay private. The Hints switch is off by default and remembered on the device. It shows high-card points and a BEN or Expert suggestion with a reason on your turn, and lets you click any auction call to see its meaning. Hints use only your visible hand, the public auction and play, and dummy once exposed.
- **Limits.** At most 100 listed and 400 unlisted tables; each public IP address can create 10 tables in any rolling 60-minute window. This limit is shared by everyone using the same public IP, and removing a table does not restore a creation. At most 32 identified connections per table; at most 8 connections per network address per table; at most 16 unidentified connections per table and 2 per address, each closed after 10 seconds. A table nobody ever joined is removed after 10 minutes, and a previously joined table is removed seven days after the last person disconnects.

In a development build with an online service configured, solo play is at `#/solo` and the online lobby is at `#/online`; the bare address opens the account-gated lobby. Builds without an online service open solo play directly. The Cloudflare deployment serves the app and tables from one address, so it uses its own origin. The old GitHub Pages copy was built with `VITE_ONLINE_URL=none` and has no online entry; it is no longer updated. Online play is available in the web app only: desktop and iOS builds do not show it, and with those builds on hold there is no plan to add it.

## Development

Requires Node.js 20 or later and pnpm.

```sh
pnpm install
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

Start the browser client with:

```sh
pnpm web:dev
```

Verify the static web package with `pnpm web:verify`. The Tauri desktop commands below still work but are on hold and will probably be deprecated (see [Status](#status)):

```sh
pnpm web:verify
pnpm tauri:dev
pnpm tauri:build
```

The browser and native clients store the current hand and all completed hands locally. PBN deals can be pasted or imported from a file; LIN hand records can be imported from a file. Select a PBN file together with its USEBIO XML results file to add the traveller to each matching board. Completed hands can be exported individually or together as PBN. A PBN file with several boards or a `ScoreTable` opens as a board set (experimental; see [Hand records and duplicate sessions](#hand-records-and-duplicate-sessions-experimental)). See the [platform delivery guide](docs/platform-delivery.md) for iOS/iPadOS simulator builds, deployment, and signing requirements.

## Hand records and duplicate sessions (experimental)

> **Experimental.** These features are still being worked on. Hand record imports have been checked with automated tests and sample files, but not a wide range of real club files, so expect rough edges. Open work is listed under "Hand records and replays" in [TODO.md](TODO.md).

There are two ways to play the same deals at multiple tables, and they answer different questions:

- **Board sets against the field** are for practicing or replaying hands from a club or tournament. You import the deals and, when available, the recorded traveller results. You play the boards solo against bots; **Against the field** compares your score with the results already in that file. No other BridgeLab tables need to be playing.
- **Online duplicate sessions** are for running a new multi-table event in BridgeLab. From the online lobby, create 2–8 tables with 4–32 generated boards, or import up to 32 boards from a PBN file. Players join the different tables, and every table plays the same board. Boards unlock in order after all tables finish; BridgeLab compares those tables' scores by matchpoints or cross-IMPs and shows the session place. For imported PBN, only board number, deal, dealer, and vulnerability enter the session; traveller rows and original play stay out. This is live multi-table play, not a comparison with an imported historical field.

In short: a **board set** compares your practice result with a field already recorded in a hand record; a **duplicate session** creates a live field from BridgeLab tables playing together.

### Board sets against the field

Play boards that were really played at a club or tournament, then see how your result compares with the other tables (the *field*).

- **Import.** In solo play, open **Import a PBN deal** (on the start screen, or in **Recent hands** from the lobby) and choose a `.pbn` file. A file with several boards, or with a `ScoreTable` (the field's results), opens as a *board set*; a single board without results imports as one deal, as before. Boards that cannot be read are skipped with a message saying how many. The import panel also offers an eight-board CC0 practice set from Bridge Training; download it and choose the file to play it.
- **Play.** Each board is dealt fresh, with its dealer and vulnerability; the top-right status card shows where you are, for example "Board 7 · 1 of 24". **Next board**, **Finish board set**, and **Leave the board set** are in the game menu. Board-set hands stay out of the rubber.
- **Compare.** When a board ends, **Against the field** scores your result by the file's `Scoring` tag (matchpoints by default, Butler IMPs for `IMP` or `Butler`, cross-IMPs for `Cross`) and shows the field's results with your row highlighted. It shows the archive's `OptimumScore` when provided, otherwise it computes double-dummy par in a background Web Worker. A board without field results shows your own score and par.
- **Original play.** If the file records the auction and play, **View original play** steps through them with Previous and Next; **Back to your result** returns to the comparison.
- **Privacy.** Files stay in this browser. Player names in a `ScoreTable` are never stored or shown; only the deals, contracts, and scores are kept.
- **Saved progress.** The active board set and your place in it survive a reload in the same browser; finished boards go to Recent hands with their field. Leaving or finishing the set, or importing another file, drops it (a library of sets is on the roadmap).

### Where to find played boards and their fields

Use files you are entitled to: your own club's games or downloads a site offers to its players. BBO's terms forbid scraping and redistributing its records, and travellers with names are personal data, so ContractPlay does not ship or fetch any of these itself. Research and sources: [`docs/research/2026-11-13-hand-record-archives.md`](docs/research/2026-11-13-hand-record-archives.md).

| Source | What you can get | Field in the PBN? |
|---|---|---|
| **ACBL Live for Clubs** ([live.acbl.org](https://live.acbl.org)) | Each club game links a PBN hand record, a USEBIO XML results file, and an ACBLscore game file. | Yes, when the PBN and USEBIO files are selected together. |
| **BridgeWebs** club sites | Results with travellers; some clubs offer the PBN deal file. | Usually not. |
| **RealBridge** (event results pages) | The "full" PBN download: every table's auction and play of each board, with that table's contract and score. | Yes, read from the tables' own results: each board is played once with the other tables as its field. |
| **Your club's director** (Bridgemate, ACBLscore, other scoring programs) | Hand records exported as `.pbn`; some programs can write a PBN with a `ScoreTable`. | Sometimes: ask for "PBN with score table". |
| **Pianola** | Results pages with hands and travellers. | No (directors can download USEBIO). |
| **Vugraph Project** (Nikos Sarantakos) | Historic championship matches with full bidding and play, as `.pbn` / `.lin`. | No field, but **View original play** works. The site now redirects elsewhere; reach it through the Wayback Machine. |
| **Dealing programs** (Bridge Composer, Dealer4, BigDeal) | Files you make yourself. | Only if you add a `ScoreTable`. |

A typical club PBN carries the deals only. It still plays as a board set, but without a field comparison unless you select it together with the matching USEBIO results file. LIN files can be imported for their deal, auction, and play, but they do not carry a full traveller.

## Project guidance

About displays the first bullet from each of the six latest dated releases in `CHANGES.md`. Lead each release with a short summary for players.

- [AGENTS.md](AGENTS.md) contains shared project instructions.
- [CLAUDE.md](CLAUDE.md) and [GEMINI.md](GEMINI.md) mirror those instructions.
- Record roadmap changes in `TODO.md` and meaningful user-facing changes in `CHANGES.md`.

## License

MIT. See [LICENSE](LICENSE).

BEN is a separate program under GPL-3.0. ContractPlay only sends it requests over HTTP, and does not include or change it.

The browser's double-dummy par worker bundles `bridge-dds` 1.4.0, licensed under Apache 2.0; see [its license](docs/licenses/bridge-dds-1.4.0.txt).
