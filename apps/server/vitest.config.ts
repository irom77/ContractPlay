import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // A developer's .dev.vars may hold real relay and BEN keys; tests must never use them.
  plugins: [cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" }, miniflare: { bindings: { TURN_KEY_ID: "", TURN_KEY_API_TOKEN: "", CALLS_FOR: "", REALTIME_ACCOUNT_ID: "", REALTIME_ANALYTICS_TOKEN: "", BEN_API_URL: "", BEN_API_KEY: "" } } })],
  test: { testTimeout: 15_000 }
});
