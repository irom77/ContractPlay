# Responsive table layout

## Intent

Keep the card table comfortable to read and use on phones, tablets, laptops, and desktop screens. The current work focuses on the card fan, player labels, and bidding box, which recently collided in a mock.

## Goals

- Keep all 13 cards visible enough to identify and select across narrow and wide viewports.
- Keep the center of the fan at its current height while adapting card size, overlap, and clipping to available width.
- Keep player names and seat labels clear of the bidding box and card fan.
- Keep the bidding controls readable and tappable in portrait and landscape orientations.
- Apply the layout consistently to all mocks and live table views that share these components.

## Non-goals

- Redesign the table or change its visual style.
- Change game rules, bidding behavior, or card interaction behavior.
- Rework unrelated lobby and account screens.

## Constraints

- Preserve the platform-neutral boundary of `packages/core`.
- Use existing table components and responsive CSS conventions.
- Update `CHANGES.md` for the visible behavior change and refresh README screenshots if their shown table layout changes.
- Verify representative phone, tablet, laptop, and desktop viewports before calling the change complete.

## Approaches

- Tune the existing viewport-based sizing and portrait/landscape breakpoints. This keeps the current table design and shared components; selected approach.
- Rebuild the table layout for small screens. This offers more room for bespoke mobile placement but adds a second layout to maintain and is not needed unless tuning proves insufficient.

## Implementation choices

Use the existing table layout and adjust responsive card sizing, fan spacing/clipping, seat placement, and auction panel positioning at narrow and short viewports. Prefer CSS variables and existing media queries so solo, online, and mock tables stay consistent. Validate the shared mock screens at representative sizes and correct any overlaps or horizontal overflow found.
