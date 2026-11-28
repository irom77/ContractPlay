# Hand Invalidation

## Goal

Let the human players who took part in a completed hand unanimously invalidate it so the result no longer contributes to the rubber. Preserve the completed hand and its full review experience. Mark saved PBN records so an invalidation survives export and import.

## Behavior

- The completed-hand result box offers an **Invalidate hand** action.
- In solo play, the sole human can invalidate the hand.
- At an online table, each human who participated in the completed hand can vote. Bots are exempt. The hand is invalidated only after all participating humans vote yes.
- A vote and the final invalidated status are server-authoritative and visible to table participants. No single online player can invalidate the hand alone.
- An invalidated hand remains in hand history with its deal, auction, play, revealed cards, result box, and bidding explanations available.
- Rubber scoring skips invalidated hands, while preserving hand order and review data. Subsequent rubber totals and vulnerability are computed without those points.
- Saved-hand PBN metadata records invalidation and PBN export/import round-trips it using `[Invalidated "Yes"]`.
- The result box reads saved status metadata (including future flags) when a saved hand is reopened for review.
- Existing completed hands without the flag remain valid.

## Scope notes

The voter set is captured from human participants in the completed hand, not bots or spectators. Multiple votes from the same player have no additional effect. Existing post-hand readiness/next-deal behavior remains unchanged.
