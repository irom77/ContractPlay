// @vitest-environment jsdom
// @ts-expect-error Client typechecking excludes Node built-ins; Vitest executes this test in Node.
import { existsSync, readFileSync } from "node:fs";
// @ts-expect-error Client typechecking excludes Node built-ins; Vitest executes this test in Node.
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

declare const process: { cwd(): string };

describe("status card styles", () => {
  it("centers the turn and hand lines under the scores", () => {
    const clientStyles = resolve(process.cwd(), "src/styles.css");
    const style = document.createElement("style");
    style.textContent = readFileSync(existsSync(clientStyles) ? clientStyles : resolve(process.cwd(), "apps/client/src/styles.css"), "utf8");
    document.head.append(style);
    const card = document.createElement("div");
    card.className = "table-status has-contract";
    card.innerHTML = '<span class="hud-side">NS</span><span class="status-pill">Your play</span><span class="board-label">Hand 2</span>';
    document.body.append(card);
    try {
      for (const line of [card.querySelector(".status-pill")!, card.querySelector(".board-label")!]) {
        expect(getComputedStyle(line).textAlign).toBe("center");
      }
    } finally {
      card.remove();
      style.remove();
    }
  });
});
