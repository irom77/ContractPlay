import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // A developer's .dev.vars may hold a real relay key; tests must never use it.
  plugins: [cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" }, miniflare: { bindings: { TURN_KEY_ID: "", TURN_KEY_API_TOKEN: "", CALLS_FOR: "", REALTIME_ACCOUNT_ID: "", REALTIME_ANALYTICS_TOKEN: "" } } })],
  test: { testTimeout: 15_000 }
});
