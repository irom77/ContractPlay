# No hints

Implemented in 0.1.12 · Valid bug · 2026-12-12 · Report `a5c9b93b-f418-49cc-8419-c457fed18463` · 12:47 UTC · v0.1.10

The online auction screenshot shows South’s Hints switch on and HINTS beside all four names, including the North and West bots. It does not establish that badges persist with the switch off. Both seat renderers in `online/OnlineTable.tsx` passed the viewer’s preference to every SeatTag. The solo callback in `App.tsx` did the same. The preview test previously expected four badges.

## Implementation and verification

1. Update `mocks/Previews.test.tsx` to expect exactly one badge on the player’s seat when enabled and none when disabled. Add focused cases in `App.test.tsx` and `online/OnlineTable.test.tsx`.
2. In solo play, match the human user seat. In both online renderers, match the viewer’s seated human identity. Exclude bots, bot stand-ins and spectators. Keep preferences local and leave suggestion logic unchanged.
3. Check mixed tables from each human’s perspective with independent settings. Toggle off, on and off again. Verify the badge stays with its owner across turns and dummy control, including a non-South seat. Check review views and refresh affected README screenshots.
4. Run `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm web:verify` before release.
