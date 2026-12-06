# Continue after a strong 1♦ opening

## Feedback report

- Report `1d8f86b0-2664-4e1b-97c0-ef8b21b53068` — **Left us with 5 S** (`bug`, submitted 2026-12-05).
- The report says “No comment.” Its attached table state shows North opening 1♦, East doubling, South responding 1♠, and North passing. North–South have only five spades together.

## Evidence

The supplied PBN deal gives North `♠8 ♥AK3 ♦KQ982 ♣KT74`, a 15 HCP unbalanced hand with five diamonds and a singleton spade; the screenshot also displays 15 HCP. South's 1♠ response is natural and shows at least four spades; it is not an invitation to stop. North should continue describing this strong hand, normally by rebidding 2♦, rather than passing and leaving the partnership in 1♠ on a five-card fit.

The auction also contains East's double of 1♦, so implementation must respect the relevant competitive agreements. However, the actual sequence after the double is `1♦–X–1♠–Pass–Pass–Pass`; the reported bot passes when North next acts after partner's response. The supplied screenshot and diagnostics substantiate the poor final contract, though the report does not identify the bot level or bidding profile.

## Expected behavior

After opening 1♦ and hearing partner's natural 1♠ response, a strong opener without spade support should make an appropriate strength and shape rebid. This hand should continue with 2♦; the bot should not pass merely because partner's response is at the one level.

## Scope

- Trace the bot's opener rebid handling for 1♦–(double)–1♠ and equivalent minor-opening/new-major-response auctions.
- Ensure competitive context does not suppress a natural rebid with a strong opener hand; preserve minimum-hand passes and applicable system agreements.
- Add focused coverage using the submitted North hand and the reported auction, plus minimum and relevant competitive controls.

## Verification

- Run focused bidding tests for the reported sequence and controls.
- Run the workspace checks required before release.

## Status

Implemented. With a 15+ HCP opener and a one-level natural response after a takeout double, the bot now continues; a five-card minor opener rebids the minor at the two level. A minimum opener may still pass. Focused player-bot coverage and the full workspace checks passed. No release has been made.
