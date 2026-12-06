# Fix the wrong transfer in the “Wrong bid” report

## Feedback report

- Report `83d58cae-fb0b-47ed-a1bb-75a65e54fccf` — **Wrong bid** (`bridge_issue`, submitted 2026-12-06).
- The report says “North should bid Hearts.” The recorded auction is `Pass – Pass – 1♣ – 1NT – Pass – 2♥ – 2♠ – Pass – Pass – Pass`.

## Evidence

The PBN deal gives North `♠QJ7 ♥QJT87 ♦JT8 ♣82`: five hearts and three spades. South's 1NT is an overcall of East's 1♣ opening. Existing bot rules make a natural five-card suit response to partner's 1NT overcall, but the hint labels 2♥ as a Jacoby transfer to spades. The screenshot and stored auction corroborate that North chose 2♥ and East competed to 2♠.

## Expected behavior

North's natural 2♥ response should be explained as a five-card heart suit, not a transfer to spades. Jacoby transfer explanations should remain for responses to an opening 1NT bid.

## Scope

- Trace bot responses to partner's 1NT overcall after an opponent's suit opening and check the current transfer agreement.
- Restrict Jacoby transfer explanations to 1NT openings.
- Add focused coverage for the submitted auction and preserve existing opening 1NT transfer explanations.

## Verification

- Run focused bidding and explanation tests for the reported auction and controls.
- Run the workspace checks required before release.

## Status

Implemented in `packages/bots/src/hints.ts`; bot bidding remains governed by its existing natural-response rules. Focused hint tests verify natural meaning after a 1NT overcall and Jacoby meaning after a 1NT opening. Removed a redundant strain comparison in `packages/bots/src/forcing.ts` that blocked the bots TypeScript build. Verification passed: `pnpm test` (1,550 workspace tests and 223 server tests), `pnpm lint`, `pnpm web:verify`, and `git diff --check`.
