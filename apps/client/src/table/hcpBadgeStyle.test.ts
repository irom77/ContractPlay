// @vitest-environment jsdom
// @ts-expect-error Client typechecking excludes Node built-ins; Vitest executes this test in Node.
import { existsSync, readFileSync } from "node:fs";
// @ts-expect-error Client typechecking excludes Node built-ins; Vitest executes this test in Node.
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

declare const process: { cwd(): string };

describe("HCP badge styles", () => {
  it("keeps the HCP value text dark against its gold background", () => {
    const clientStyles = resolve(process.cwd(), "src/styles.css");
    const stylesheet = readFileSync(existsSync(clientStyles) ? clientStyles : resolve(process.cwd(), "apps/client/src/styles.css"), "utf8");
    const badgeRules = [...stylesheet.matchAll(/\.hcp-badge\s*\{([^}]*)\}/g)];
    expect(badgeRules.at(-1)?.[1]).toContain("color: var(--deep)");
  });
});
