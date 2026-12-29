import type { BenchmarkObject } from "./benchmark-object.js";
import type { LobbyObject } from "./lobby-object.js";
import type { TableObject } from "./table-object.js";
import type { SessionObject } from "./session-object.js";

declare global {
  namespace Cloudflare {
    interface Env {
      ASSETS: Fetcher;
      DB: D1Database;
      /** Exact app origin; HTTPS required outside explicitly enabled localhost development. */
      AUTH_PUBLIC_ORIGIN?: string;
      AUTH_ALLOW_INSECURE_LOCALHOST?: string;
      /** Comma-separated internal account IDs of bootstrap admins (more can be granted on /admin). */
      BENCHMARK_ADMIN_ACCOUNT_IDS?: string;
      /** "off" lets new addresses sign in without an admin's approval; anything else holds them for approval. */
      AUTH_SIGNUP_APPROVAL?: string;
      /** Approved sender on the configured provider's verified/onboarded domain. */
      AUTH_EMAIL_FROM?: string;
      /** Cloudflare Email Service binding; takes precedence over the Resend adapter. */
      EMAIL?: SendEmail;
      AUTH_EMAIL_PROVIDER?: "resend";
      /** Worker secret (or ignored local .dev.vars); never store in Wrangler vars. */
      RESEND_API_KEY?: string;
      /** Cloudflare Realtime TURN key (Worker secrets, or ignored local .dev.vars). Without both, tables offer no calls. */
      TURN_KEY_ID?: string;
      TURN_KEY_API_TOKEN?: string;
      /** "admins" offers calls to admins only, to try them on the live site; anything else offers them to every signed-in player, once REALTIME_* is set. */
      CALLS_FOR?: string;
      /** Cloudflare's own count of relay traffic, required before calls open to everyone. The token (a Worker secret) needs Account Analytics: Read. */
      REALTIME_ACCOUNT_ID?: string;
      REALTIME_ANALYTICS_TOKEN?: string;
      /** The BEN bridge engine's service (Worker secrets, or ignored local .dev.vars): its base address without a trailing slash, and the key it expects. Without the address, solo offers no BEN bots. */
      BEN_API_URL?: string;
      BEN_API_KEY?: string;
      TABLES: DurableObjectNamespace<TableObject>;
      BENCHMARKS: DurableObjectNamespace<BenchmarkObject>;
      LOBBY: DurableObjectNamespace<LobbyObject>;
      SESSIONS: DurableObjectNamespace<SessionObject>;
    }
  }
  type Env = Cloudflare.Env;
}
