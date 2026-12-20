# Show hearts first after 1♣–1♦

Implemented in 0.1.34 on 2026-12-20 for report `5711869b` from 0.1.33.

After two passes and an uncontested 1♣–1♦, the expert hint chose 1♠ with four cards in each major and 14 high-card points. Reproduced in SAYC and 2/1 even after swapping the major holdings. With only four hearts and three spades it chose 1♥.

Prefer 1♥ when choosing between these two four-card suits. This leaves responder room to show spades at the one level. West's cards were hidden. A synthetic minimum response reproduced Pass over 1♠, so leave responder logic unchanged.

1. Add focused suggestBid and bot tests in packages/bots for both systems using a balanced 4–4–2–3 opener with a doubleton diamond. Check both placements of the major honors.
2. Trace the shared opener rebid selection and prefer hearts in this tie after an uncontested 1♣–1♦. Preserve other auctions, raises and strength requirements.
3. Verify the hint explains four or more hearts, a spade-only major still yields 1♠, and responder can show spades over 1♥. Run pnpm test.
