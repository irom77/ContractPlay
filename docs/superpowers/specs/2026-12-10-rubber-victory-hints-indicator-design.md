# Rubber victory and hint status design

## Intent and scope

Make a completed rubber feel celebratory and make hint status recognizable at a glance. The victory treatment overlays the rubber results screen briefly with an animated message naming the winning partnership. When hints are enabled, a compact labeled `HINTS` badge appears beside player names in the solo table. The cue should remain clear without taking much space.

Goals: show the winner's two partnership names; retain a readable scorecard; make active hints apparent at a glance. Non-goals: changing rubber scoring, hint behavior, or online table controls. Keep the core package unchanged and follow existing reduced-motion and accessibility conventions where available.

## Approaches

- A short animated overlay over the result screen, then the scorecard remains unobstructed. This celebrates the win and keeps results readable; recommended and selected.
- A persistent static banner. It is simpler but competes with the scorecard for attention.
- For hints, a star-only badge is compact but ambiguous; the selected approach is a small labeled `HINTS` badge beside each displayed player name, which states the status directly.

## Implementation direction

Use the existing rubber summary and side names to identify the winning partnership. Render the overlay only when a rubber has a winner, animate its entrance and exit, and honor reduced-motion preferences. Use the existing solo seat-label rendering hook to append the hint badge while hints are enabled; keep the existing Hints switch as the control. Add focused UI coverage and update `CHANGES.md`; `TODO.md` does not change because hints are already complete and no roadmap status changes.

## Builder decisions

The builder may choose animation timing, styling, and accessible announcement details consistent with existing UI patterns. No dependencies or core changes are expected.
