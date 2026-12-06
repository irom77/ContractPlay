# MiniBridge Design

## Intent

Add MiniBridge as a selectable game mode for solo and online tables so new players can learn point counting, declarer play, and defense without a conventional bidding system.

## Goals

- Keep the existing auction mode and saved games working unchanged.
- In MiniBridge, calculate and display all four HCP totals automatically; the higher-point partnership declares, and its higher-point player declares (dealer-order tie break).
- Once declarer is known, show dummy and let declarer choose a legal strain and level. Reuse the existing contract play, scoring, claims, and review flows.
- Validate every MiniBridge action in the platform-neutral core; bots use the same actions in solo and on server-managed tables.
- Let the lobby choose MiniBridge for solo and multiplayer tables; persist the choice with setup/table state and expose it to online clients.

## Non-goals

- MiniBridge bidding conventions, auctions, doubles, or a MiniBridge-specific scoring system.
- Changing existing SAYC/2/1 games, benchmark sessions, or duplicate-session formats.
- A teaching curriculum or hints specific to MiniBridge beyond visible HCP totals.

## Rules and behavior

- `GameState` records the selected mode. Auction mode remains the default for old records and callers.
- MiniBridge phases are contract choice, play, and completion. HCP values are calculated and shown as soon as the deal starts; they do not require player actions.
- The partnership with more HCP declares. Its member with more HCP is declarer; an equal individual count is resolved by dealer order. An equal partnership total is assigned to North-South.
- Declarer sees dummy before choosing a contract. The choice is any level 1–7 and any strain. The opening leader is declarer's left-hand opponent.
- Solo and table bots choose a legal contract deterministically from declarer's hand and dummy: prefer an eight-card major fit, then an eight-card minor fit, otherwise no-trump; choose game (4 of a major, 5 of a minor, or 3NT) with 25+ partnership HCP and a one-level part-score otherwise. Defenders do not see hidden hands.
- Existing hand history stores the typed MiniBridge contract-choice action, so undo, replay, PBN export, and saved records can reconstruct the phase transitions. PBN continues to represent the resulting contract and play; calculated HCP is not encoded in PBN.

## Approaches

1. Extend shared `GameState` and `GameAction` with MiniBridge phases/actions, then reuse core play and scoring. Chosen: this preserves server validation, immutable transitions, hand history, and existing play workflows.
2. Add an independent MiniBridge engine and translate its result into a bridge game. Rejected because it duplicates history and risks drift in undo, claims, scoring, and review.
3. Run point announcements and contract selection only in the client, then start ordinary bridge. Rejected because online actions would not be server-validated and solo/online behavior could diverge.

## Constraints and open implementation choices

- `packages/core` must stay platform-neutral; no UI, browser, native-host, or database imports.
- Preserve prior serialized `GameState` data by treating a missing mode as auction.
- The existing bidding `TableStyle` is used by benchmark and duplicate-session systems; avoid silently changing those paths. Table mode selection should be represented separately from bidding style.
- Keep current solo setup persistence tolerant of missing fields.
- Calculated HCP is public, but cards remain hidden according to current `PublicGame` visibility rules; dummy becomes visible only after contract selection.
- An equal partnership HCP total is assigned to North-South; this is the chosen tie rule and needs a core test.
