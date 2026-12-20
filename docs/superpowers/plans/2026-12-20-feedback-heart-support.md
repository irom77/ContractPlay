# Show support after interference over a preempt

Pending fix for report `40ac208d` from 0.1.33. Reproduced in 0.1.34.

After 2♦–2♥–3♣, West passed with three hearts, 11 HCP and a singleton club ace. Changing only 3♣ to Pass produced 4♥ at all four skill levels in SAYC and 2/1. In `packages/bots/src/competitive.ts`, `advancePreemptOvercall` requires a pass after partner's overcall. The ordinary overcall rule requires a one-level opening.

1. Add a regression in the bot system tests with a synthetic hand of similar strength and shape. Test both systems and compare the uncontested auction.
2. Handle a natural intervening suit bid when partner overcalls a weak two in a major. Apply the existing fit and game thresholds where game remains legal. Avoid forcing a raise with weak support.
3. Verify the qualifying hand shows support, the hint explains the raise, and a subsequent pass over partner's 4♥ remains available. Cover weak hands, insufficient support, competition above game and unchanged notrump calls. Run pnpm test.
