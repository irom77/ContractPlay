# Completed TODO archive

Completed checklist entries moved from [TODO.md](TODO.md), first on 2026-10-28 and as items are completed since. Open work remains in TODO.md; completed subtasks are listed here under their roadmap section.

## Deprecated roadmap items

- [~] Move the public online address to `bridge.romaniuk.us`. Deprecated; `https://contractplay.niuk.workers.dev` remains the public address. The DNS setup notes are retained for reference only (`docs/bridge-custom-domain-setup.md`).

### Retired on 2026-12-11

These seven items were removed from the active roadmap without verifying completion.

- [~] Verify cross-device seat recovery and archive sync.
- [~] Verify a deal replay live.
- [~] Extend authorization beyond host and seated-player rules.
- [~] Verify the live admin workflows for approving, denying and blocking players.
- [~] Add table invitations.
- [~] Complete web and online-table regression checks and release runbooks.
- [~] Harden `POST /api/deals/results` against D1 write abuse.

### Retired on 2026-12-25

This item was retired without being completed: it had no finish condition. A narrower late-AutoPlay item replaced it, completed the same day (see Hand records and replays below).

- [~] Review the effect of assistance weights on live rubber results, including late AutoPlay use. Separate bidding from play only when a reliable comparison is available.

## Foundation

- [x] Establish the pnpm workspace, root scripts, and CI (workspace dependencies installed; lockfile generated; local checks pass).
- [x] Complete immutable auction/play state, scoring, and undo/replay in `packages/core` (focused coverage includes auction modifiers, legality, 13-trick completion, scoring examples, and history reconstruction).
- [x] Complete initial PBN support (parser and serializer are extracted into `packages/pbn`; round-trip, seats/vulnerabilities, comments, tags, malformed records, and board-isolation coverage is in place).
- [x] Rename the app, workspace package scope, and repository to ContractPlay.

## Solo app

- [x] Build responsive React client and bridge table UI (auction, legal card play, result display, keyboard-accessible controls, and phone/tablet/desktop viewport checks).
- [x] Make the play-phase auction available from a collapsed right-edge drawer, draw classic suit-colored playing cards, and show active/played seats during a trick.
- [x] Add local solo setup, PBN import/export with retained supported tags/comments, autosave/resume, recent hand history, review, and take-back.
- [x] Add deterministic beginner bots with basic SAYC / 2/1 opening-and-pass bidding and legal card selection.
- [x] Refine beginner openings: 15–17 balanced 1NT, five-card majors, minor fallback.
- [x] Open balanced 20–21 HCP hands with 2NT and 22+ HCP hands with strong 2♣; respond to 2♣ with waiting 2♦ and rebid balanced 22–24 in 2NT or 25–27 in 3NT.
- [x] Open strong 2♣ with a six-card-or-longer hand estimated at 9+ playing tricks below 22 HCP; respond positively with an 8+ HCP five-card suit or balanced hand, and raise a supported positive major to game.
- [x] Continue after a waiting 2♦ response to strong 2♣: use Stayman/transfers over opener's balanced 2NT rebid, raise natural suit rebids with support, place 3NT with balanced values and a stopper, or pass a weak hand without a fit.
- [x] Over a 2NT opening, use Stayman with a four-card major, transfers with a five-card major, or 3NT with a balanced game hand; show or deny a major, find an alternate spade fit after a heart reply, and place the contract after the reply.
- [x] After a 1NT opening, use 2♠ with a weak hand and a six-card minor; opener relays to 3♣, and responder passes with clubs or corrects to 3♦ with diamonds. See [implementation plan](docs/superpowers/plans/2026-10-26-notrump-minor-signoff.md).
- [x] After a 1NT opening, invite 3NT with 3♣/3♦ on a six-card minor with two of the top three honors and 10–15 HCP; opener bids 3NT with a top honor and at least two-card support, otherwise passes. See [implementation plan](docs/superpowers/plans/2026-10-26-notrump-minor-invitations.md).
- [x] Add a limited uncontested balanced 1NT response.
- [x] Add basic uncontested raises after partner opens 1♥ or 1♠.
- [x] Make a weak 4M preemptive raise with 5+ card support, a singleton or void, and fewer than 10 HCP in SAYC and 2/1.
- [x] In SAYC, respond 3NT to a major opening with a balanced 16–18 HCP hand and two-card support when no four-card other major is available.
- [x] Add a balanced 1NT response with 6–9 HCP after a major opening when responder has fewer than three-card support.
- [x] Add a balanced 1NT response with 6–9 HCP after a minor opening when responder has fewer than five-card support.
- [x] Add one-level new-suit responses with 4+ cards and 6+ HCP where a higher one-level suit is available.
- [x] Add uncontested minor responses: five-card raises at 6–12 HCP and balanced 2NT/3NT responses at 10–15 HCP.
- [x] Add limited uncontested two-level new-suit responses with 4+ cards and 10+ HCP where no one-level new-suit response is available.
- [x] In SAYC, make a natural jump-shift response with 5+ cards and 19+ HCP when unpassed; opener describes a major fit, strong balanced hand, or natural suit, and responder places game. Expert bots can use the Grand Slam Force with 18+ HCP and two top trump honors, or Blackwood after opener confirms a major fit at game; 2/1 keeps its direct two-level response agreement. Other slam continuations remain open.
- [x] Complete the uncontested SAYC 1♠–2♥ response with 10+ HCP and 4+ hearts: opener raises a three-card fit, describes a natural side suit, rebids spades without a heart fit, or shows balanced 18–19 HCP in 2NT; responder places or invites game based on the rebid and fit.
- [x] Add basic opener continuations after a one-level new-suit response: rebid a 6+ card opening suit or show a balanced 12–14 HCP hand in 1NT after a minor opening.
- [x] Extend balanced opener rebids after a one-level new-suit response: 12–14 HCP in 1NT and 18–19 HCP in 2NT.
- [x] Add an uncontested minimum opener raise of responder's major with four-card support.
- [x] Add an invitational opener jump raise of responder's major with four-card support and 16–18 HCP.
- [x] After an invitational opener jump raise to 3M, responder accepts game with 10+ HCP or passes with fewer points in both SAYC and 2/1.
- [x] After a one-level major response, place game with an unbalanced 19+ HCP opener and four-card support in both SAYC and 2/1.
- [x] Add a natural 2♣ opener rebid after 1♦–1♠ with five diamonds and four clubs.
- [x] After 1♦–2♣ in SAYC, rebid a five-card diamond suit naturally; responder raises with four-card support and 10+ HCP.
- [x] After an uncontested SAYC 1M–2m response, opener shows a natural four-card side suit with 13–18 HCP (reverse at 16–18), rebids 2NT with balanced 18–19 HCP, or repeats the five-card major with 12–18 HCP when no side suit applies. With a maximum unbalanced 19+ HCP hand, opener jump-raises responder's minor with four-card support, jump-shifts to a four-card side suit, or jump-rebids a six-card major. Responder raises a four-card fit, shows an unbid four-card major with 10+ HCP, invites in 2NT, shows preference for opener’s major, or places game after a strong rebid. After a 2NT rebid, responder places 4M with three-card support or 3NT without a major fit. After a two-level alternate-major rebid, opener raises with three-card support or continues in the original major without a fit. After a repeated major, responder can invite in 2NT or raise the major, and opener accepts either invitation with 16+ HCP.
- [x] After SAYC 1♠–2♣–2♥, responder shows invitational preference with 2♠ on 11–12 HCP and exactly two spades.
- [x] In the same auction, responder can invite with a natural 3♣ on 10–11 HCP and five or more clubs; at 11 HCP, the documented 2♠ preference takes priority with a doubleton spade.
- [x] In the same auction, responder can invite with a three-card heart fit and 10–11 HCP; show the fit ahead of minor-suit or doubleton-spade preference.
- [x] After SAYC 1♠–2♣–2♦, responder can limit a 10–12 HCP hand with exactly two spades by rebidding 2♠, invite in 2NT with a balanced hand and heart stopper, rebid a six-card club suit, or raise diamonds with four-card support.
- [x] After 1♥–2♦–2♠ or 1♠–2♦–2♥, responder can raise the shown major with four-card support and 10+ HCP; opener accepts with 16+ HCP and passes the invitation with less.
- [x] Add natural opener rebids in a separate four-card higher suit, including 16+ HCP reverses when responder's suit makes a one-level rebid unavailable.
- [x] After an uncontested one-level suit response, rebid a separate four-card lower-ranking suit naturally at the two level with an unbalanced 12–18 HCP hand in SAYC and 2/1.
- [x] Add a balanced responder invitation or game bid after opener's uncontested 1NT rebid.
- [x] Add a natural five-card major signoff after opener's uncontested 1NT rebid with a minimum responder hand.
- [x] Invite game in a five-card major at 3M with 10–12 HCP after opener's uncontested 1NT rebid.
- [x] Add 2/1 forcing 1NT responses with 6–12 HCP when no direct new-suit or minimum raise applies; 10–12 HCP three-card major limit raises start with 1NT.
- [x] Require a 2/1 opener with 12–17 HCP to continue after forcing 1NT, including a manufactured three-card minor rebid when needed.
- [x] Allow direct game-forcing 2/1 responses with three-card support for opener's major.
- [x] Continue a 2/1 game force by showing a four-card side major when responder lacks three-card support for opener.
- [x] After 1♠–2♣–2♦, show four hearts at 2♥ without three-card spade support; opener raises a three-card heart fit to 3♥ and responder places 4♥, or opener places 3NT without the fit. See [implementation plan](docs/superpowers/plans/2026-10-26-two-over-one-responder-side-major.md).
- [x] Verify the reciprocal 1♥–2♣–2♦–2♠ sequence: opener raises a three-card spade fit and responder places 4♠.
- [x] Rebids a six-card 2/1 response suit after opener repeats the major.
- [x] Show a four-card side major after a direct 2/1 response with 12–17 HCP.
- [x] After 1♥–2♣ or 1♠–2♣, show a four-card diamond suit with 12–17 HCP when a higher-priority four-card major is unavailable; responder can raise the shown diamonds with four-card support.
- [x] After an unpassed 1M–2♦ response in 2/1, opener can show a natural four-card club suit with 12–17 HCP at 3♣; responder shows a four-card side major, reaches 5♣ with four-card club support, rebids 3♦ with six diamonds and reaches 5♦ after opener's raise, or places 3NT without a fit or long suit.
- [x] After a direct 2/1 response in a minor, opener raises a four-card fit at the three level with 12+ HCP when unbalanced; responder places 5m with four-card support. Balanced 18–19 HCP hands still rebid 2NT.
- [x] Raise opener's shown side major to game with four-card support in a direct 2/1 game force.
- [x] Continue to game after opener's balanced 2NT rebid in a direct 2/1 sequence.
- [x] Add responder's 11–12 HCP 2NT invitation or three-card major limit raise after opener's natural minor rebid.
- [x] After 1♠–1NT–2♣, rebid a five-card heart suit below direct 2/1 response strength; after 1♥–1NT–2♣/2♦, rebid a five-card spade suit below direct two-level response strength. Opener invites with 3M on 16+ HCP and three-card support or returns to the opening major; responder accepts at 8+ HCP in SAYC or 10+ in 2/1.
- [x] Respect passed-hand exceptions: lower the direct two-level response threshold and do not force opener to rebid after a passed-hand 1NT response.
- [x] Treat a 1NT response after an opponent's double or one-level overcall as natural and nonforcing in 2/1, with 6–9 balanced HCP and a stopper over an overcall.
- [x] Cover interference exceptions to the 2/1 forcing 1NT agreement: the force is off after an opponent acts; responder can use natural 1NT over a double or one-level overcall, and natural 2NT over a two-level overcall with a stopper.
- [x] Make a simple 2M raise with 6–9 HCP and three-card support after a one-level overcall.
- [x] Redouble an opponent's double of partner's one-level suit opening with 10+ HCP.
- [x] Add a natural two-level lower side-suit rebid after a major opening and an uncontested 1NT response.
- [x] After 1♥–1NT, show a four-card spade suit with a 2♠ reverse and 16+ HCP, preferring a four-card lower side suit when available.
- [x] After 1♥–1NT–2♠, responder shows a three-card heart or spade fit, rebids 2NT with values and a spade stopper, or continues naturally in a minor.
- [x] Add broader opener continuations and strength ranges, including the balanced 20–21 HCP 3NT rebid after 1M–1NT.
- [x] After 1m–1NT, rebid 2NT with a balanced 18–19 HCP opener; responder accepts with 8+ HCP.
- [x] After 1m–1M–2NT in SAYC and 2/1, responder places 3NT with a balanced 8+ HCP hand and passes below that range.
- [x] After 1m–1NT, rebid a six-card minor with 12–17 HCP.
- [x] After 1M–1NT, rebid a six-card opening major when no lower four-card side suit is available.
- [x] After 1M–1NT in SAYC, jump rebid a six-card major with 16–18 HCP when no side suit takes priority.
- [x] After 1M–1NT, bid game directly with 19+ HCP and a six-card major when no side suit takes priority.
- [x] After opener's invitational 3M rebid, accept with 8+ HCP in SAYC or 10+ in 2/1, and pass below that range.
- [x] After 1M–1NT in SAYC, rebid a five-card opening major with 12–15 HCP when no side suit is available.
- [x] After 1M–1NT, rebid 2NT with a balanced 18–19 HCP hand.
- [x] After 1M–1NT–2m, responder raises opener's major to game with 13+ HCP and three-card support; 11–12 HCP remains invitational.
- [x] After 1M–1NT–2m, require stoppers in both unbid suits for a balanced 11–12 HCP 2NT invitation; with a doubleton in opener's major and a missing stopper, prefer 2M. See [implementation plan](docs/superpowers/plans/2026-10-26-forcing-notrump-stopper-requirement.md).
- [x] After 1M–1NT–2m, raise opener's minor to 3m with an unbalanced 11–12 HCP hand and five-card support in both SAYC and 2/1; opener accepts in 3NT with 16+ HCP, four-card support, and stoppers in the other suits. See [implementation plan](docs/superpowers/plans/2026-10-26-forcing-notrump-minor-raise.md).
- [x] After 1M–1NT–2m, show a doubleton preference for opener's major with up to 9 HCP when responder lacks four-card support for opener's minor; preserve a five-card alternate major rebid in both SAYC and 2/1. See [implementation plan](docs/superpowers/plans/2026-10-26-forcing-notrump-major-preference.md).
- [x] After 1M–1NT–2NT, responder bids 3NT with 6+ HCP to accept game.
- [x] After 1M–1NT–2M, responder invites with 3M on 10–12 HCP and three-card support, or 2NT with a balanced hand.
- [x] After 1♠–1NT–2♥, responder raises with three-card heart support on 10–12 HCP or places 4♥ with 13+; a balanced responder without a heart fit invites in 2NT or bids 3NT.
- [x] Complete uncontested raise continuations: in both styles, opener invites or places game after 1M–2M and responder accepts or passes; in SAYC, opener accepts or passes after 1M–3M. 2/1's 10–12 HCP three-card fit remains in the forcing 1NT route. See [implementation plan](docs/superpowers/plans/2026-10-27-major-raise-continuations.md).
- [x] Keep 2/1 forcing 1NT limited to unpassed responders: `passedBeforeOpening` already selects Standard passed-hand responses after a third-seat opening, and opener's forcing continuation has the same passed-hand guard. Existing regression coverage verifies nonforcing passed-hand responses. See [coverage audit](docs/research/2026-10-27-sayc-2-1-coverage-audit.md).
- [x] After a one-level response and opener's suit rebid, use fourth-suit forcing with 10+ HCP when three suits have been bid; opener shows support, a notrump stopper, or rebids the opening suit. The fourth suit may be artificial.
- [x] After 1♠–2♥, opener raises to 3♥ with three-card support and responder completes 4♥ in the game force.
- [x] After an uncontested 1M–2m–3m 2/1 game force, responder with three-card support and 15+ HCP shows the major fit at 3M and opener completes 4M; 13–14 HCP fast-arrives in 4M. See [implementation plan](docs/superpowers/plans/2026-10-28-two-over-one-fit-slam-interest.md).
- [x] Keep the 2/1 force active after responder rebids a six-card minor; opener raises three-card support and responder places the minor game.
- [x] When opener lacks three-card support for that minor rebid, place the game force in 3NT.
- [x] After opener's balanced 2NT rebid, responder chooses 3NT without a three-card major fit, even with a six-card 2/1 minor.
- [x] After opener's balanced 2NT rebid, show a four-card side major without a three-card fit for opener; opener raises a three-card fit and responder places game, or opener bids 3NT without the fit. See [implementation plan](docs/superpowers/plans/2026-10-26-two-over-one-side-major-after-notrump.md).
- [x] After responder shows a four-card side major in a 2/1 game force, opener raises to game with three-card support.
- [x] After 1M–2♣–2M, responder can show a four-card side major at the two level without three-card support; opener raises a three-card fit and responder places game, or opener places 3NT without the fit. See [implementation plan](docs/superpowers/plans/2026-10-26-two-over-one-side-major-after-repeat.md).
- [x] Without three-card support for responder's side major, opener places the game force in 3NT.
- [x] Stop at 4M after opener accepts a major fit; continue to 5m only when a long minor fit remains below game.
- [x] Include 1♥–2♠ as a 2/1 game force: require 13+ HCP and five spades, raise opener's three-card spade support to game, and place opener's balanced 2NT rebid in game according to major support.
- [x] Over an uncontested 1NT opening, use Stayman with a four-card major and 8+ HCP or transfer with a five-card major; opener shows a major or accepts the transfer, and responder places an invitation or game, including an alternate spade fit after a heart reply.
- [x] After a 1NT–2♣–2♦ Stayman denial, responder can show a five-card major naturally at the two level, and opener raises with three-card support.
- [x] In Expert, use Smolen after 1NT–2♣–2♦ with game-going 5-4 majors: bid the four-card major at the three level, let opener raise the longer major to game with three-card support or bid 3NT, then pass with five cards or correct to the six-card major. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-smolen.md).
- [x] Use quantitative 4NT with a balanced 16+ HCP hand without a major fit over 1NT, and accept with 6NT at 17 HCP; over 2NT, invite with a balanced 12+ HCP hand without a major fit and accept at 21 HCP.
- [x] In Expert, use direct 4♣ Gerber over 1NT with 19+ HCP or 2NT with 16+ HCP on a balanced hand without a four-card major; opener answers the ace count and responder places 4NT or 6NT.
- [x] Use Jacoby 2NT in uncontested auctions as a game-forcing raise with 13+ HCP and four-card major support in both styles; opener shows shortness or bids game, then responder places game.
- [x] In Intermediate play, follow second-hand-low except when a higher honor can cheaply cover an opponent's led honor; do not cover partner's lead. Advanced and Expert inherit this behavior while retaining Advanced's separate third-hand honor tactic. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-cover-honor.md).
- [x] Add an Advanced bot skill that follows Intermediate bidding and plays the top touching honor third hand when partner is winning.
- [x] Add an Expert bot skill that inherits Advanced play, uses direct Gerber over notrump openings, makes splinter raises with four-card major support and one singleton/void, and uses Blackwood after Jacoby shortness, accepted splinter raises, or a 2/1 game-forcing major fit with 18+ HCP; after a Jacoby game rebid, responder can use the Grand Slam Force with two top trump honors, and opener bids 7M with two of A/K/Q in trumps or 6M otherwise. Other expert bidding/play strategies remain planned.
- [x] In Expert play, when the chosen opening lead would underlead an ace against a suit contract, lead that ace from the same suit; preserve existing notrump leads.
- [x] After a 2/1 game force establishes a major fit and responder places 4M, opener uses the Expert 5NT Grand Slam Force with 18+ HCP and two top trump honors; responder bids 7M with two of A/K/Q or 6M otherwise. Keep the exact auction separate from the Blackwood king ask. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-grand-slam-force-two-over-one.md).
- [x] After an Expert splinter is accepted with 4M, responder can use 5NT with 18+ HCP and two top trump honors; opener bids 7M with two of A/K/Q or 6M otherwise. With 18+ HCP but fewer than two top trump honors, preserve 4NT Blackwood. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-grand-slam-force-after-splinter.md).
- [x] After a Blackwood 4NT ace ask, use 5NT to ask for kings once all four aces are known; answer at the six level and bid a major grand slam only with all four kings confirmed. Keep this separate from the Jacoby Grand Slam Force. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-blackwood-kings.md).
- [x] Continue Expert Blackwood after a 2/1 side-major fit found through 1M–2♣–2♦–2M–3M or a direct minor response followed by opener's natural side-major rebid and responder's game raise; include ace responses, the 5NT king ask, and grand-slam placement. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-two-over-one-blackwood.md).
- [x] Continue Expert Blackwood after an uncontested 2/1 minor fit is confirmed by opener's three-level raise: ask for aces with 4NT at 18+ HCP, ask for kings when all four aces are known, and place a minor grand slam only when all four kings are confirmed. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-two-over-one-minor-blackwood.md).
- [x] After an uncontested 3♣/3♦ opening, Expert uses 4NT Blackwood with 19+ HCP and five-card support, then the existing ace and king asks to place 5m, 6m, or a confirmed 7m. When all aces are known, ask for kings only if responder holds 1–3 kings; with none, place 6m, and with all four, place 7m directly. See [implementation plan](docs/superpowers/plans/2026-10-27-expert-blackwood-weak-three-minors.md).
- [x] After 3♣/3♦–3♥/3♠–4M confirms a major fit, Expert responder with 19+ HCP and six cards in the major can ask for aces with 4NT, ask for kings after all four aces are known when holding 1–3 kings, and place 6M/7M. See [implementation plan](docs/superpowers/plans/2026-10-27-expert-blackwood-after-weak-three-major-fit.md).
- [x] In Expert, use Texas transfers to place game with a six-card major: 8–9 HCP over 1NT and 0–9 over 2NT, with 4♦ to hearts and 4♥ to spades; opener accepts and responder passes. Stronger hands retain the Jacoby route. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-texas-transfers.md).
- [x] In Expert, use Puppet Stayman over 2NT to find four- and five-card major fits, then place game in a fit or notrump. With a 6–4 major holding, responder can transfer to game after opener denies a fit. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-puppet-stayman.md).
- [x] Use Reverse Drury in Expert auctions after a third- or fourth-seat major opening: a passed responder with 3+ card support and 10–12 support points bids artificial 2♣; opener signs off in 2M with up to 12 HCP, shows a sound opening with 2♦ on 13–15, or bids game with 16+; responder places 3M or 4M, and opener accepts an invitation with 15+ HCP. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-reverse-drury.md).
- [x] After an opponent's natural 2♦/2♥/2♠ overcall of 1NT, use Lebensohl: relay with 0–7 HCP and 5+ cards in a lower-ranking suit, or with 8–9 HCP and 5+ in a higher suit; after 3♣, sign off or invite naturally. With 10+ balanced HCP, bid 3NT directly without a stopper or relay before 3NT with one. Direct three-level new suits with 10+ HCP are game-forcing; cue-bid for Stayman with a four-card other major, using direct versus slow cue bids to show the stopper; opener shows a major or bids 3NT, and responder places game in a found fit. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-lebensohl-weak-suits.md).
- [x] After an uncontested 1♣/1♦–1♥/1♠–1NT auction, Expert SAYC responder uses artificial 2♣ Checkback; Expert 2/1 responder uses New Minor Forcing with the unbid minor. Both require 10+ HCP and a five-card response major or four-card other major. Opener shows three-card support, a four-card side major, or denies both (2♦ in SAYC Checkback; 2NT in 2/1 NMF). Responder places major game or invites only with an eight-card fit; with a shorter fit, balanced hands with stoppers can place/invite in notrump. Opener accepts a 3M invitation with 14+ HCP. See [Checkback plan](docs/superpowers/plans/2026-10-26-expert-checkback-stayman.md) and [NMF plan](docs/superpowers/plans/2026-10-26-expert-new-minor-forcing.md).
- [x] Open a natural weak two in a six-card major or diamond suit with 5–11 HCP and at least two honors among ace through ten, provided there is no outside four-card major.
- [x] Respond to a forcing 2NT weak-two inquiry: rebid the suit with 5–8 HCP; with 9–11 show an ace/king feature or bid 3NT without one, then let responder choose game.
- [x] After a weak two, respond in a natural five-card suit with 10–14 HCP as a one-round force; opener repeats the weak suit with 5–8 HCP or shows a feature/bids notrump with 9–11. Responder can place major game with 13+ HCP after opener's minimum. See [implementation plan](docs/superpowers/plans/2026-10-26-weak-two-new-suit-response.md).
- [x] Allow preemptive 3M/4M raises of a weak two with trump support, and a natural 3NT response with a balanced game hand and no major fit.
- [x] Add initial intermediate bidding: make a natural direct overcall of an opponent's one-level suit opening with a five-card suit, 8+ HCP at the one level or 10+ HCP at the two level.
- [x] Make weak jump overcalls over a one-level opening: six-card majors to the two level and seven-card minors to the three level with 5–11 HCP and a suit containing at least two honors.
- [x] In Intermediate, open 3♣/3♦/3♥/3♠ with 5–10 HCP, a seven-card suit with two honors among ace through ten, and no outside four-card major. See [opening plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-opening.md).
- [x] After an uncontested 3♥/3♠ opening, raise to 4M with four-card support and 15+ HCP, or with 4.5+ estimated quick tricks even with singleton trump support; opener passes. See [game-raise plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-major-game-response.md) and [quick-trick plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-quick-trick-game-response.md).
- [x] Bid 3NT over partner's 3♣/3♦/3♥/3♠ only with nine own tricks (an eight-card AKQJ side suit, an outside ace, and A or Kx in the other side suits); opener passes. See [notrump response plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-notrump-response.md).
- [x] In Expert, use 4NT Blackwood directly over an uncontested 3♥/3♠ with 19+ HCP and three-card support; opener answers aces, responder asks for kings after all four aces are known when holding 1–3 kings, places 6M with none, or 7M with all four. See [Blackwood plan](docs/superpowers/plans/2026-10-26-expert-blackwood-over-weak-three.md).
- [x] After an uncontested 3♣/3♦ opening, show a six-card major with 16+ HCP and two honors among ace through ten; opener raises a three-card fit or repeats the minor, and responder places 4M. Advanced and Expert inherit the Intermediate sequence. See [natural major response plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-natural-major-response.md).
- [x] After an uncontested 3♥ opening, show a six-card spade suit with 16+ HCP and two honors; after 3♠, show a six-card heart suit with 16+ HCP and two honors. Opener raises a three-card fit to game or repeats the preempt suit, then responder places or passes. Advanced and Expert inherit the sequence. See [major new-suit response plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-major-new-suit-response.md).
- [x] After an uncontested weak three-level opening, raise with three to six cards in opener's suit to the level one above responder's trump length; opener passes. Stronger direct responses retain priority. See [preemptive fit raise plan](docs/superpowers/plans/2026-10-27-intermediate-weak-three-preemptive-fit-raise.md).
- [x] Complete the audited Expert weak-three game and slam continuations: retain the existing game, 3NT, natural major-response, and direct/minor-fit Blackwood routes; add Blackwood after 3♥–3♠–4♠ and the 5NT Grand Slam Force after a weak-three major fit reaches game. See [implementation plan](docs/superpowers/plans/2026-10-28-expert-weak-three-slam-continuations.md).
- [x] Use Michaels cue-bids over one-level openings: show both majors over a minor or the other major plus a minor over a major; accept 2NT as a minor-suit ask after a major cue-bid.
- [x] Make a direct 2NT overcall over a one-level suit opening with at least five cards in each of the two lowest unbid suits.
- [x] After partner's Unusual 2NT and an opponent's pass, make a simple level-three preference for the better-supported shown suit.
- [x] After partner's Unusual 2NT and an opponent's pass, place a balanced hand with 13+ HCP in 3NT.
- [x] After partner's Unusual 2NT, jump-preempt in the best-supported shown suit with 5+ card support and 0–9 HCP.
- [x] Cue-bid opener's suit after Unusual 2NT with 13+ HCP and 3+ support for a shown suit; overcaller places game with 13+ HCP or shows a minimum preference at level 3.
- [x] After the minimum overcaller preference, accept game with 16+ HCP and three-card support; pass with 13–15 HCP.
- [x] Make a natural 1NT overcall with a balanced 15–18 HCP hand and a stopper in opener's suit.
- [x] After a partner's 1NT overcall, use 2♣ Stayman with 8+ HCP and a four-card major; show a four-card major or deny one with 2♦, then invite or place game according to responder strength and fit.
- [x] Make natural suit responses after a partner's 1NT overcall with 6+ HCP: show a five-card suit at the two level, or a six-card club suit at 3♣ because 2♣ is Stayman.
- [x] After a partner's 1NT overcall, invite in 2NT with a balanced 8–9 HCP hand or bid 3NT with a balanced 10+ HCP hand when no four-card major is held.
- [x] After Stayman over a 1NT overcall, show four spades when a heart reply does not fit; let the overcaller raise spades or deny the fit in notrump, then let responder place game.
- [x] Add intermediate card-play tactics: win cheaply when an opponent is winning, or play low when partner is winning.
- [x] Raise partner's one- or two-level overcall with 3+ card support and 6–10 support points.
- [x] Cue-bid opener's suit with 3+ card support and 11+ support points after partner's one- or two-level overcall.
- [x] After advancer's strong-raise cue-bid, repeat the overcall with a minimum, show a three-card side suit with 11+ HCP, and bid game with 15+ HCP.
- [x] After a simple raise of an overcall, invite game at the three level with 11–14 HCP after a one-level overcall and bid game with 15+ HCP.
- [x] Advance a one-level overcall with natural 1NT on a balanced 8–11 HCP hand with a stopper in opener's suit.
- [x] Advance an overcall with a natural five-card new suit: 6+ HCP at the one level and 11+ HCP when bidding at the two level.
- [x] Make a direct takeout double with opening strength, shortness in opener's suit, and support for the unbid suits.
- [x] In Intermediate, make a balancing takeout double after a one-level opening and two passes with 10+ total points including shortness, shortness in opener's suit, and support for the unbid suits; permit the passed advancer to make a minimum natural advance after opener passes.
- [x] In Intermediate, use Support Doubles after a minor opening, a one-level major response, and a suit overcall: double with exactly three-card support or raise with four or more at the cheapest legal level. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-support-doubles.md).
- [x] Advance partner's takeout double with minimum or jump suit bids, natural notrump with a stopper, or a strong cuebid.
- [x] After a major-suit advance of a takeout double, pass with a minimum, raise with 16–18 support points, jump-raise with 19+ support points, and accept game over a jump advance with 15+ support points.
- [x] After advancer's strong cuebid of opener's suit, name the doubler's longest available major, then longest available minor.
- [x] After opener's partner raises over a takeout double, compete in a natural four-card suit with 6–8 support points, jump with 9–11, or cue-bid the raised suit with 12+.
- [x] Lead the top honor from a touching honor sequence when on lead.
- [x] When no honor sequence applies, lead fourth-highest from the longest suit of four or more cards.
- [x] Cover deterministic seeded deals for bid/card stability, legal card selection, and the bot's public play-context boundary.
- [x] Expose Beginner, Intermediate, Advanced, and Expert bot skills in solo setup.
- [x] Cover the currently scoped competitive auctions, doubles, interference, and convention edge cases.
- [x] Apply natural notrump responses with stoppers and simple major raises after one-level overcalls or takeout doubles in both SAYC and 2/1.
- [x] Add the same natural notrump responses after minor openings.
- [x] Raise a minor opening after a one-level overcall with 5+ support and 6–9 HCP.
- [x] After a minor opening and one-level major overcall, use 5+ cards for a natural one-level major response over 1♥ and a negative double to show 4+ cards in the unbid major with 6+ HCP.
- [x] After a minor opening and one-level minor overcall, bid an available four-card major at the one level with 6+ HCP.
- [x] After a minor opening is doubled, respond naturally in an available four-card suit at the one level with 6+ HCP.
- [x] Cue-bid a one-level overcall after a minor opening with three-card support and 10+ HCP to show a game-forcing raise.
- [x] Cue-bid one- or two-level overcalls after a major opening with three-card support and 10+ HCP to show a strong raise.
- [x] After a major opening and one-level overcall, make a natural two-level new-suit response with 5+ cards and 10+ HCP in both styles.
- [x] After a major opening and a one-level overcall, bid an available new suit at the one level with 4+ cards and 6+ HCP in both styles.
- [x] After a major opening and a one-level major overcall, use a negative double with 4+ diamonds and 6+ HCP in both styles.
- [x] After 1♥–(1♦)–1♠, opener raises with four-card support: 2♠ on 12–15 HCP, 3♠ on 16–18, and 4♠ with 19+; without four spades, opener rebids a six-card heart suit at 2♥ on 12–15 or 3♥ on 16–18, or shows a balanced hand with a diamond stopper at 1NT on 12–14 or 2NT on 18–19 HCP.
- [x] After 1♥–(1♦)–1♠–1NT, responder invites with 2NT on a balanced 10–12 HCP hand or 3♠ with five-card support, and places 3NT/4♠ with 13+ HCP.
- [x] After 1♠–(2♥), responder can make a negative double with 4+ diamonds and 6+ HCP in both SAYC and 2/1.
- [x] After a two-level overcall of a major opening, raise to the three level with 3+ card support and 6–9 HCP in both styles.
- [x] After a major opening and a two-level minor overcall, use a negative double with 4+ cards in the unbid major and 6+ HCP.
- [x] Add an Intermediate natural takeout double over a one-level suit opening, with 13+ total points including shortness and support for the unbid suits.
- [x] Add Intermediate advances after a takeout double: minimum bids with 0–8 HCP, jump bids with 9–11, natural 1NT/2NT with a stopper, and a cuebid with 12+ HCP.
- [x] Use 2NT after a takeout double to show a 10+ point limit raise or better with four-card major or five-card minor support in both styles; opener distinguishes minimum and maximum.
- [x] Connect card-play hint UI to legal move generation and optional solver recommendations. (Without a solver, the client highlights all legal cards; it makes no strategic claim.)
- [x] Add an About item to the menu that displays the current app version (About ContractPlay in the table menu opens a dialog with the version).
- [x] Give played hands randomly generated names and show the date played in the hand history instead of generic labels such as "Hand 1" or "Hand 2" (names are stored with each saved hand; older saves get a stable name from their id).
- [x] Apply a vibrant green radial gradient to the table background (bright emerald center fading to deeper green edges).
- [x] Add a faint, centered felt watermark with card suits and a bridge logo (low opacity, non-interactive).
- [x] Let a human hand control to bots at any point during an active deal and have bots finish the remaining auction and play (Let bots finish this hand in the table menu; Take back control or Take back returns it).
- [x] Stop bots passing forcing bids: natural opener rebids over a new-suit response and a negative double, responder rebids over a reverse and over a new suit after a two-level response, and answers to cue-bid raises, at every skill level.
- [x] Apply competitive and continuation rules after passes before the opening bid, keeping passed-hand agreements when opener's partner passed.
- [x] Respond with 6+ points to one of a suit and 8+ to 1NT whatever the shape, jump or reverse as opener with 19+, and bid game when the partnership is known to hold 26 points in an uncontested auction.
- [x] Implement intermediate through expert strategies and complete SAYC / 2/1 agreements: a shared agreement layer (`packages/bots/src/system.ts`) covers openings through 4-level preempts and 3NT, notrump structures, strong 2♣ and weak-two continuations, Jacoby 2NT answers, limit-raise and game-try answers, fourth suit, Blackwood with the king ask, and game-forcing 2/1 sequences that never stop below game.
- [x] Implement distinct SAYC and 2/1 response agreements: SAYC passes 1NT with a balanced five-card minimum where 2/1 bids a three-card minor over the forcing 1NT; 2/1 two-level responses are forcing to game, SAYC ones promise 10+ and a rebid.
- [x] Add intermediate, advanced, and expert bidding/play strategies with distinct tested behavior: Intermediate acts over preempts and 1NT and opens at the four level; Advanced balances, reopens with a double, opens light in third and fourth seat, draws trumps, ruffs, and plays third hand high; Expert cashes established winners, leads singletons against suit contracts, and keeps winners when discarding.
- [x] Advance partner's takeout double by strength at every level (jump with 9–11, cue-bid with 12+), and act over opponents' preempts and 1NT openings with takeout doubles, penalty doubles, and natural overcalls.
- [x] Extend the game-with-known-values check to contested auctions (combined 25+ shown points place a major game, 3NT with stoppers, a minor game, or a penalty double); simulated deals with 27+ HCP stopping in a partscore fell from about 2.7% to about 1%.
- [x] Make the rule classes read auctions relative to the opening bid themselves; `createBot` no longer strips leading passes.
- [x] Show recent release highlights in About and flag new versions between games.

## Platform delivery

- [x] Configure a shared Tauri 2 host, native PBN file dialogs with scoped access, lifecycle saves, and a shared SVG app icon.
- [x] Build the web client with relative asset paths and add a static-build verifier and GitHub Pages deployment workflow.
- [x] Add Windows/macOS installer CI and a macOS iPad simulator build-and-launch workflow; add draft desktop releases from version tags.
- [x] Pass Windows and macOS installer builds and the iOS/iPadOS simulator build/install/launch workflows in [GitHub Actions](https://github.com/irom77/ContractPlay/actions/runs/40745554895).
- [x] Document Windows/macOS signing, Apple signing and store submission, web deployment, and account/device requirements in [the platform guide](docs/platform-delivery.md).
- [x] Enable GitHub Pages with the Actions source and confirm its first deployment (live at https://irom77.github.io/ContractPlay/ since 2026-11-10).

## Bots

- [x] Review bidding, leads and trick-by-trick play across all 117 available records and fix third-hand honour play (2026-12-11). The [review](docs/superpowers/plans/2026-12-11-bot-remediation.md#historical-play-review) records missing auctions and limits on seat attribution.
- [x] Validate auction-aware leads on [5,000 independent deals](docs/superpowers/plans/2026-12-11-bot-remediation.md#independent-opening-lead-trial) at Advanced and Expert (2026-12-11). Keep current defaults given mixed results across bidding systems.

- [x] Process the 117-hand [December export](docs/superpowers/plans/2026-12-11-bot-remediation.md) with the automated replay tool (2026-12-11). Five records lacked auctions. Across the remaining 112 hands, all 8,072 proposed calls and 896 proposed opening leads were legal.
- [x] Fix Stayman agreements, reverse bidding and opening-lead explanations and add regression tests (2026-12-11).
- [x] Compare experimental auction-aware leads with default leads (2026-12-11). On the ten deals where leads changed, Advanced lost eight defensive tricks overall and Expert gained five. Defaults stayed unchanged.

- [x] Named bots: players' own saved characters that play differently. Completed the six trait dials with the old aggressiveness presets preserved; own characters in solo with an editor, results and account sync (migration 0005); and own characters at online tables, with owner-only result attribution. Plan: `docs/superpowers/specs/2026-11-25-bot-traits-design.md` (2026-11-25).
- [x] Allow players to configure bot aggressiveness levels (Conservative, Normal, Aggressive), alongside skill and bidding style, in solo settings and when creating an online table. Plan: `docs/superpowers/plans/2026-11-25-bot-aggressiveness.md`.
- [x] A cast of twelve named solo bots (one per skill level and temperament) to pick as partner and each opponent, named at their seats. Plan: `docs/superpowers/plans/2026-11-25-named-bots.md`.
- [x] Results with each named partner: hands played, average score a hand, and contracts made when declaring, beside the partner pick and under Your partners in Recent hands. Plan: `docs/superpowers/plans/2026-11-25-partner-results.md`.
- [x] Results against each named opponent: hands against and your average score a hand, beside the opponent picks and under Your opponents in Recent hands. Plan: `docs/superpowers/plans/2026-11-25-partner-results.md`.
- [x] Named bots at online tables: any bot seat can be a named bot, playing at its own skill and aggressiveness; names on the seating screen, at the table, on the scorecard, and in the lobby. Plan: `docs/superpowers/plans/2026-11-25-online-named-bots.md`.
- [x] Results with and against named bots at online tables, and the whole record (solo and online) saved to the account so it follows a player across devices. Plan: `docs/superpowers/plans/2026-11-25-online-bot-results.md`.
- [x] Release continuous bot benchmarks: `0006_bot_benchmarks.sql` was applied and `BENCHMARK_ADMIN_ACCOUNT_IDS` configured in production on 2026-11-26, and the Worker/DO scheduler is deployed. Verified on production on 2026-11-26: the scheduler queues rounds on its own one at a time (round 1 at 16:25, round 2 at 16:55 UTC), the benchmark admin API refuses signed-out requests (401) and signed-in accounts outside the allowlist (403), generated boards have public replays, and an imported PBN job (test profiles, retired afterwards) kept its tables unlisted and unwatchable, published scores only (`private-import`, no replay, no cards in any public endpoint) and showed deal and play to the admin only. Calibration reviewed on 2026-11-27 after 38 sessions (three full rotations): live ratings replay exactly from the public results, seats and partners are balanced, and the order follows skill; see "Live review" in `docs/benchmark-rating-calibration.md`. Plan: `docs/superpowers/plans/2026-11-25-bot-benchmark-leaderboards.md`.
- [x] Stronger bots: card play and bidding by simulation in solo, an endgame solver and key cards for online Experts, and benchmark ladder version 2 (0.1.50–0.1.67; completed plan: [`docs/superpowers/plans/2026-12-20-stronger-bots.md`](docs/superpowers/plans/2026-12-20-stronger-bots.md), results: [`docs/bot-strength-baseline.md`](docs/bot-strength-baseline.md)). Leftovers are open in TODO.md.

## Online multiplayer

- [x] Public human player leaderboard at `#/players`, linked from the lobby and online/solo game menus; the lobby shows its top human ratings above Bot leaderboard. It uses one running Glicko-2 rating across authenticated rubber sessions, includes account display names automatically, and starts recording at rollout; duplicate session results can be added later. Plan: [`docs/superpowers/plans/2026-12-05-human-player-leaderboard.md`](docs/superpowers/plans/2026-12-05-human-player-leaderboard.md) (2026-12-05).
- [x] Add a private player feedback inbox for bugs, bidding or play concerns, and enhancement requests, with screenshots, game diagnostics, and an optional contact email for follow-up. Star ratings remain planned. Plan: [`docs/superpowers/plans/2026-11-30-player-feedback.md`](docs/superpowers/plans/2026-11-30-player-feedback.md) (2026-11-30).
- [x] Admin roles, sign-up approval and a block list. All of `/admin` and `/api/admin/*`, including the online-table removal panel, requires a signed-in admin; new addresses wait for approval; admins reach `/admin` from the lobby. Plan: [`docs/superpowers/plans/2026-11-27-admin-accounts.md`](docs/superpowers/plans/2026-11-27-admin-accounts.md) (2026-11-27).
- [x] Wait for every present human to confirm before dealing the next online hand, and open each new hand (solo and online) with a shuffle-and-deal animation.
- [x] Add sign-in (authentication) so a seat and hand history follow a person across devices. Email magic links, linked seat recovery, and account-owned online archives pass the workspace release checks; deployment setup and live verification remain below.
- [x] Provision the sign-in D1 database and apply production migrations.
- [x] Verify the Resend sending domain and configure the production Worker with `RESEND_API_KEY` and `signin@romaniuk.us`.
- [x] Let signed-in players change their account name from the lobby. Verified live on the deployment on 2026-11-24.
- [x] Replay archived deals on every second new hand (solo against bots and online tables), with an anonymous D1 archive and a result comparison against earlier results. Design: `docs/superpowers/specs/2026-11-24-deal-replays-design.md`.

- [x] Build sessions, table lifecycle, and server-authoritative actions (delivered with guest identity only: a display name and a device secret; sign-in remains open in TODO.md).
- [x] Protect private hands and recover live tables after disconnects.
- [x] Connect lobby/table UI and verify reconnect, stale actions, and duplicate delivery.
- [x] Deploy the online tables to Cloudflare: live at https://contractplay.niuk.workers.dev; the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set, so pushes to `main` deploy automatically.
- [x] Add solo-style bidding, card-play, and call-meaning hints to online tables; suggestions use only the viewer's visible cards and public play.
- [x] Add a UI preview mode at `#/mocks` that steps through realistic lobby, seating, auction, declaring, dummy, defending, and result screens built from real table states, with tests that keep each screen in its state.
- [x] Play forced cards automatically (the only legal card) in solo and online play, with a setting to turn it off, and add Auto play so a bot plays the user's cards for the rest of the deal.
- [x] Add claims (all remaining or a number; humans accept or reject online, robots check with an exact search), a queued next card played when your turn starts, and card backs for hidden hands, with `#/mocks` screens for the claim answer and the queued card.
- [x] Add solo-play screens to `#/mocks`: new deal, auction and declaring against bots, Auto play, claiming, the game menu, settings, recent hands, the rubber result, and hand review.
- [x] Align solo play with online tables: the shared game menu (Take back in it, no Redo), the draggable Auto play banner, and online turn wording.
- [x] Offer Auto play during the auction too (solo and online), and start its banner in the top-right corner, clear of the side seats.
- [x] Gather online table controls into a collapsible game menu: Back to lobby, Take back (your last call or card, with any bot play since), Cancel this hand (host), and Leave the table at any time (a bot finishes the hand).
- [x] Name saved hands after the player's dealt cards (`SKT9_HKQJ32_CA2_D543`) instead of random two-word names.
- [x] Reach the device's recent hands (solo and online alike) from the lobby and the online game menu, and from the solo start screen when no hand is in progress.
- [x] Add a development-only `/admin` page to list and remove listed or unlisted online tables; its open access must be replaced with RBAC before public production use.
- [x] Let declarer ask about defensive lead and carding agreements during play.

## Scoring

- [x] Score solo play as rubber bridge by default, with single deals as an option.
- [x] Score online tables as rubber bridge by default (dealer from North, vulnerability from games won, Rubber score in the game menu), with running totals as a choice when creating a table; tables made before this keep running totals.
- [x] Replace the end-of-hand rubber score with a paper-pad scorecard in solo and online play: partnerships either side of a divider, above and below the line, dotted game lines with an arrow to the winner, totals, a breakdown of the last hand's points, a rubber-over summary with next steps, and **Scores** in the game menu.

## Hand records and replays

- [x] Play PBN board sets (several boards or a `ScoreTable`) board by board in solo play, compare the result with the file's field by its `Scoring` method (matchpoints, Butler IMPs, or cross-IMPs), and view the original auction and play after each hand. Research: `docs/research/2026-11-13-hand-record-archives.md`; plan: `docs/superpowers/plans/2026-11-13-pbn-board-sets-vs-field.md`. Code: `packages/core/src/field.ts` (comparison), `packages/pbn/src/pbn.ts` (`ScoreTable`, inheritance, `pbnBoardToRecord`), `packages/persistence` (`BoardSet`, `HandRecord`), `apps/client/src/boardSet.ts`, `apps/client/src/table/FieldResult.tsx`, and the board-set flow in `apps/client/src/App.tsx`.
- [x] Skip the ACBL Live for Clubs archive check per user direction after the endpoint returned a Cloudflare challenge and HTTP 403. A representative PBN `ScoreTable` was imported in Chromium, played to completion, and shown against the field without leaking pair names; no scoring-program export was available in this environment.
- [x] Import the common BBO LIN hand-record subset (deal, board number, dealer, vulnerability, auction, and play) from browser and native file pickers. LIN does not provide a full traveller; invalid deals are skipped and unplayable recorded actions are omitted. Covered by parser and app file-selection tests.
- [x] Pair board-numbered USEBIO traveller scores with PBN deals in the browser and native file pickers. Names and pair identifiers are discarded; adjusted percentage rows remain artificial and do not enter raw-score comparison. Chromium also imported the PBN+XML pair and confirmed the saved traveller row contains only score and contract details.
- [x] Board-set follow-ups from the MVP review: a board with illegal recorded play stays playable without **View original play**; skipped boards are reported on the single-board import path; saved hands retain the player's seat for comparison; original play opened from a saved-hand review returns with **Back to the review**.
- [x] PBN parser tidy-ups: `ScoreTable` warning line numbers retain blank lines; invalid `Dealer` inheritance reports one error; table row indentation is preserved; brace comments inside tables are not read as rows; single-board import reuses the parsed document.
- [x] Board-set test gaps: saved-hand review covers its field panel, original play, and return position; an East–West saved player is compared from that side at App level; IMP threshold boundaries and a replay failure partway through are covered.
- [x] Compute double-dummy par when PBN has no `OptimumScore`. The Apache-licensed DDS WebAssembly solver runs in a Web Worker; PBN-provided par takes precedence, and solver failure leaves the rest of the result usable. Verified in Chromium against a known deal and in the result panel.
- [x] Bundle a licensed board set. Recent hands offers the WBF-endorsed Bridge Training CC0 “Ruffing in the short hand — Level 1” PBN set (8 deals, auctions, contracts, and opening leads), with source links on every board and licensing documented in [`docs/board-sets.md`](docs/board-sets.md). See [the source and license research](docs/research/2026-11-13-licensed-board-sets.md). PBN `OptimumScore` is shown as double-dummy par. Neuberg is applied to PBN matchpoints when a board has fewer scored traveller rows than the fullest board in the set; PBN `Butler-2` datums exclude one high and one low field score.
- [x] Import a user-supplied PBN board set into an online duplicate session. Only validated deal and board metadata are uploaded; field rows and original play stay out of session storage.
- [x] Play duplicate between online tables: create 2–8 tables with 4–32 generated boards; all tables get the same board, boards unlock in order after every table reports, and the live view shows cross-table matchpoints or cross-IMPs and session place. Passed-out boards count as zero; incomplete boards do not enter the standing.
- [x] Write exported PBN as PBN 2.1 lays it out, so other programs read it: no blank lines between tags or sections, and the Play section has one trick per line with each card in its seat's column. Import already reads both layouts.
- [x] Replay a previously played random deal from Recent hands; its completed result is compared with earlier attempts at the same deal in a matchpoint traveller.
- [x] Keep multiple imported board sets in Recent hands with saved progress, resume, restart, delete, a bounded local library, and portable JSON backup export/import.
- [x] Compare consecutive same-seat attempts in Recent hands and account for assistance in Human rubber ratings.
- [x] Let Expert bots rebid the same deal and optionally play their contract.
- [x] Offer **Replay** on every finished solo hand: play it yourself, outside the rubber score and named-bot results, or watch Expert bots.
- [x] Let a player replay the finished hand at an online table, unscored, while the others watch.
- [x] Stop late AutoPlay from shielding a rating loss: it reduces rating gains but not losses.
