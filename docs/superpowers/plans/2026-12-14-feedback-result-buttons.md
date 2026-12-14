# Responsive result controls

Reports `94b7a952` and `b975a6a3` show clipped actions on iPad in 0.1.21 after a rubber win and a claimed hand. Large padding, vote margins and wrapping push controls below the visible scorecard.

Group the next deal, Expert replay and Close together. Keep navigation and invalidation separate. Use compact buttons with wrapping labels and preserve vertical scrolling for long scores. Check mocks 13, 15, 26 and 27 at tablet, desktop and phone sizes for horizontal overflow, reachable controls and clear seat labels.

Verified in Chromium with touch emulation across nine viewport sizes per mock. All controls were reachable without horizontal scrolling. Short phone screens can scroll vertically. The solo and online table suites passed (243 tests).
