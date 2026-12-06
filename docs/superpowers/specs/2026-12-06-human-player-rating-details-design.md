# Human player rating details

## Intent

Let visitors understand what contributes to a player's public leaderboard rating and inspect the recorded outcomes behind it.

## Goals and limits

- Clicking a player on `#/players` opens details without leaving the leaderboard.
- Explain Glicko-2 rating, RD as uncertainty, provisional eligibility, and which sessions count.
- Show public rating history per completed session: completion date, format, outcome, opponent display names, and that player's rating/RD before and after.
- Keep the history read-only and restricted to rating facts already derived from authenticated, server-recorded outcomes. Do not expose account IDs, hand records, or private profile data.
- Preserve the current leaderboard summary and its loading/error behavior.

## Approaches

1. Expand a row with a model explanation only. This is small but cannot show which results changed a rating.
2. Expand a row with the explanation and a per-player result history. This adds a public history endpoint but directly answers the request. **Recommended and selected by the user.**

## Design

Add a public read-only API that resolves a leaderboard display name and that player's snapshots in chronological order. Each history entry includes format, completion time, same-session opposing player display names, pre-session rating/RD, and post-session rating/RD. Derive the pre-session values from the preceding snapshot (or initial rating/deviation for the first entry). Keep response size bounded and return not-found for players without public rating history. Use an opaque public player key from the leaderboard response rather than display name as an identifier, since display names can change or collide.

On the client, make each row a keyboard-accessible disclosure control; opening it shows the rating explanation and history with loading, empty, and failure states. Match the existing leaderboard visual style and keep one player detail open at a time.

## Constraints and verification

Keep `packages/core` platform-neutral. Add focused server-store, route, and client tests using existing workspace commands. Update `TODO.md` and `CHANGES.md`; the README's existing leaderboard description remains accurate unless the new history changes its stated behavior.
