# Show support after interference over a preempt

Implemented in 0.1.35 on 2026-12-20 for report `40ac208d` from 0.1.33. Reproduced in 0.1.34.

After 2♦–2♥–3♣, West passed with three hearts, 11 HCP and a singleton club ace. Changing only 3♣ to Pass produced 4♥ at all four skill levels in SAYC and 2/1. In `packages/bots/src/competitive.ts`, `advancePreemptOvercall` previously required a pass after partner's overcall. The ordinary overcall rule requires a one-level opening.

1. Added a regression in the bot system tests with a synthetic hand of similar strength and shape. Tested both systems and compared the uncontested auction.
2. Handled a natural intervening suit bid when partner overcalls a weak two in a major. Applied the existing fit and game thresholds where game remains legal. Kept weak hands free to pass.
3. Verified the qualifying hand shows support, the hint explains the raise, and a subsequent pass over partner's 4♥ remains available. Covered weak hands, insufficient support, competition above game and unchanged notrump calls.
