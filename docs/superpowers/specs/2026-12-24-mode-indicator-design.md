# Mode indicator design

Status: approved 2026-12-24.

## Intent

Every table looks the same since 0.1.80, so a player can no longer tell at a glance whether they are at an online table (and which), playing solo, or looking back at a finished hand. Show it always, without taking room from the cards.

## Design

- **Mode line.** The last line of the status card (top right) names the mode, followed by the hand or board number that was already there. A long table name is cut with "…"; the full name is its tooltip.
- **Dark frame.** Drawn around the screen edge only when the viewer cannot affect the hand. The gold turn line stays on top of it. Watching a live table gets a thinner frame.

| Mode | Mode line | Frame |
|---|---|---|
| Online table | ● table name | – |
| Solo against bots, imported boards | Solo | – |
| Solo without bots | Solo · All seats | – |
| A saved deal played again | Solo · Deal again | – |
| Bot benchmark practice | Practice | – |
| Reviewing a hand or its original play | Review | dark |
| Expert replay | Expert replay | dark |
| Benchmark replay | Replay | dark |
| Watching a bot table | Watching · table name | dark, thinner |

Non-goals: the lobby, leaderboards, seating and admin pages, which have titles; and automatic repeats of older deals, which have a notice.

## Approaches

- Mode line plus a frame for looking back (chosen): words need no learning, and the frame has one meaning.
- A coloured frame for every mode: a colour code to learn, competing with the gold turn line.
- A separate banner: takes height from the cards, most of all on phones.

## Build

1. `table/tableMode.ts`: the `TableMode` type and `soloMode()`, which picks the solo screen's mode; unit tests.
2. `TableView` takes a required `mode`, so no table can leave it out, and draws the line and frame.
3. Pass it from solo, online play and result, observer, Expert replay and benchmark replay. Expert replay's status text, which only repeated the mode, becomes the trick number.
4. Check at tablet and phone sizes; refresh README and sign-in tour images; release 0.1.81.
