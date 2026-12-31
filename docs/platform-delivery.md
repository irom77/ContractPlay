# Platform delivery

ContractPlay ships one React/Vite client to the web and through a Tauri 2 host to Windows, macOS, iOS, and iPadOS. The native host uses OS file pickers for PBN import/export and limits file-system access to files selected in those dialogs. Game state is autosaved to local storage after each game change and flushed when the app is hidden or closed.

## Build locally

Install the workspace dependencies with `pnpm install --frozen-lockfile`.

### Web

- Start development with `pnpm web:dev`.
- Build and verify the static package with `pnpm web:verify`.
- The output is `apps/client/dist`; relative asset paths allow hosting at a domain root, a repository subpath, or in Tauri.
- GitHub Pages is no longer deployed by this repository. Its existing static copy at https://irom77.github.io/ContractPlay/ has no online entry and is not updated. To use another static host, deploy `apps/client/dist`.

### Windows and macOS

> **On hold.** Windows and macOS builds are on hold and will probably be deprecated; the web app at https://contractplay.niuk.workers.dev is the supported way to play. The steps below are kept for reference.

Install Rust stable and the Tauri platform prerequisites, then run:

```sh
pnpm tauri:dev
pnpm tauri:build
```

On Windows, install Microsoft C++ Build Tools with the **Desktop development with C++** workload and ensure WebView2 is available. Building MSI installers may also require the optional VBScript Windows feature; NSIS installers do not. On macOS, install Xcode or its command-line tools for desktop builds. CI builds Windows MSI and NSIS installers and macOS app and DMG bundles on their respective runners; successful builds are retained as workflow artifacts.

### iOS and iPadOS

iOS builds require macOS, full Xcode, CocoaPods, and the Rust Apple targets. Generate the Xcode project and run on a simulator or a connected device with:

```sh
pnpm --filter @contractplay/client exec tauri ios init
pnpm --filter @contractplay/client exec tauri ios dev
```

The CI workflow has a job that builds an iOS simulator app, installs it on an available iPad simulator, launches it, and uploads the app bundle and screenshot. It is on hold (`if: false` in `.github/workflows/ci.yml`) while iOS and iPadOS are not being pursued. iPadOS uses the same universal iOS app target; there is no separate iPadOS package. A real iPhone/iPad run is still needed before public release.

For a device or App Store package, build on macOS with an Apple signing identity and provisioning profile, for example:

```sh
pnpm --filter @contractplay/client exec tauri ios build --target aarch64 --export-method app-store-connect
```

The CI simulator build does not require Apple signing credentials. Device installation, TestFlight, and App Store distribution do.

## Online tables on Cloudflare

Online tables run on a Cloudflare Worker in `apps/server`. The Worker serves the built web client from `apps/client/dist` and runs the tables and the lobby as Durable Objects (SQLite-backed). The service is live at https://contractplay.niuk.workers.dev. Cloudflare is the only maintained web deployment.

### Deployment

Pushes to `main` trigger the Cloudflare workflow. It installs dependencies, verifies and builds the web app, then deploys the Worker. The repository's GitHub Actions secrets provide the Cloudflare credentials; keep them out of source control. For a manual deployment, run `pnpm run deploy` from the repository root (plain `pnpm deploy` is a different, built-in pnpm command).

Before pushing a release to `main`, run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm web:verify`. The deploy workflow does not apply D1 migrations or configure mail: complete the prerequisites below before deploying features that need them. Everything at `/admin` and under `/api/admin/*` needs a signed-in admin: an account listed in the `BENCHMARK_ADMIN_ACCOUNT_IDS` secret (bootstrap admins) or granted admin rights on `/admin` (stored in `account_admins`).

### Admins and sign-up approval

Apply D1 migration `0007_admin_accounts.sql` before deploying this feature (`pnpm --filter @contractplay/server exec wrangler d1 migrations apply contractplay-auth --remote`); without it, sign-in requests and `/api/auth/me` fail. Sign-up approval is on unless the Worker var `AUTH_SIGNUP_APPROVAL` is `off`: a sign-in request from an address with no account and no approval is stored in `signup_requests` and no mail is sent. Accounts that already exist sign in as before. On `/admin`, **Approve** emails a fresh 15-minute link and marks the address approved, so later requests get links straight away; **Deny** removes the request and emails a refusal (`sendSignupDenied`); **Block** adds the address to `blocked_emails`, drops its request and unused links, and revokes its sessions. The admin API is `GET /api/admin/accounts`, `PUT|DELETE /api/admin/users/{accountId}/admin`, `POST /api/admin/signups/approve|deny` and `POST /api/admin/blocked` with `{ "email": … }`, and `DELETE /api/admin/blocked/{email}`.

Use `pnpm --filter @contractplay/server exec wrangler deploy --dry-run` (after `pnpm build`) to check that the configuration bundles without deploying.

### Bot benchmark scheduling

D1 migration `0006_bot_benchmarks.sql` was applied to production on 2026-11-26. Migration `0014_benchmark_dd_metrics_v2.sql` (applied by the deploy workflow) versions the double-dummy metrics: v2 judges the auction for each seat's partnership against par. Rows recorded before it stay v1 and are left out of profile diagnostics until an admin refreshes their job, either with `POST /api/admin/benchmarks/jobs/{jobId}/double-dummy` or by running `node apps/client/scripts/analyze-benchmark.mjs <origin> <job-id>`, which refreshes the job after analysing any new boards. The refresh works from the stored baselines and results, so jobs whose deals were compacted can be refreshed too. The `BENCHMARK_ADMIN_ACCOUNT_IDS` Worker secret (comma-separated `accounts.id` values) was set in production on 2026-11-26; replace the whole list with `wrangler secret put` to add or remove admins. Use profile version `v2` and engine version `contractplay-bots-v2` for the current built-in profiles (`BENCHMARK_ENGINE_VERSION` in `packages/benchmark`); jobs with any other engine version fail. Migration `0015_benchmark_engine_v2.sql` (applied by the deploy workflow) gives each active v1 profile a v2, moves active cohorts to v2 and retires v1. Set a cohort's `intervalMinutes` to a positive multiple of five, or leave it null for manual starts. The Worker checks due cohorts every five minutes. The next eligible tick queues a round when the previous job has ended and the queue has room. Pausing a cohort's job holds its place until resume or cancel. An admin can also press **Stop** beside **Watch** on a benchmark table in Open tables, or on the watch screen of one of a running job's tables: it calls `POST /api/admin/benchmarks/tables/{tableId}/stop`, which cancels that table's job like Cancel in `/admin` (`GET /api/admin/benchmarks/tables/{tableId}` names the job and its status).

Each job uses one duplicate session. The coordinator executes one job at a time, and the queue allows eight active jobs including paused jobs. Tables play each admitted board on their own alarms. A board that stays unfinished for 30 minutes after its tables start or the job resumes times out. Finished replay facts and released scores survive live table cleanup.

### Email sign-in prerequisites

The production D1 database is provisioned and its migrations are applied. Resend sender domain `romaniuk.us` is verified, and the production Worker secret `RESEND_API_KEY` is set. The configured sender is `ContractPlay <signin@romaniuk.us>`; real delivery, cross-device seat recovery, and archive sync still need live verification. All commands below run from the repository root and use `apps/server/wrangler.jsonc` through the server workspace.

1. **Create and bind D1.** Authenticate Wrangler to the intended Cloudflare account, then create the database:

   ```sh
   pnpm --filter @contractplay/server exec wrangler d1 create contractplay-auth
   ```

   Copy the actual returned `database_id` into the existing `d1_databases` entry in `apps/server/wrangler.jsonc`. Keep `binding: "DB"`, `database_name: "contractplay-auth"`, and `migrations_dir: "migrations"`; do not add a second binding or invent an ID. The production database is now bound in the checked-in config. If the database already exists, get its ID with `pnpm --filter @contractplay/server exec wrangler d1 info contractplay-auth` instead of creating another. See [D1 commands](https://developers.cloudflare.com/d1/wrangler-commands/).

2. **Apply migrations explicitly.** Local migrations prepare the development database; remote migrations prepare the bound production database. `--remote` changes production data, so confirm the selected account and real binding first. Wrangler tracks applied files; deploy alone does not apply them.

   ```sh
   pnpm --filter @contractplay/server exec wrangler d1 migrations apply contractplay-auth --local
   pnpm --filter @contractplay/server exec wrangler d1 migrations apply contractplay-auth --remote
   ```

   **Deal replays need migrations `0003_deal_archive.sql` and `0008_replay_rotation.sql`** (`0003` creates `archived_deals` and `deal_results`; `0008` tracks replay rotation). Apply them with the `--remote` command above before, or at the same time as, deploying the replay feature, because the deploy workflow does not apply D1 migrations. Until they are applied, hands still deal and finish normally; nothing is archived and no replays are offered, because archive failures never block play. The archive is anonymous (deal, auction and play, and result only) and keeps solo and online deals in separate pools (the public solo routes never serve or add to deals first dealt at an online table). It offers replays once every four hands and chooses the least recently replayed eligible deal in each pool; its routes are rate-limited per address (`POST /api/deals/results` 120/hour, `GET /api/deals/replay` 60/hour). Verify live by finishing hands at online tables, or solo hands against bots, and checking at least 24 hours later that the fourth hand shows the "Replayed deal" notice.

   **Results with named bots need migration `0004_bot_results.sql`** (table `bot_results`). Apply it with the `--remote` command above. Until it is applied, `/api/account/bot-results` answers 503: players' records still build up in their browsers and go to their accounts at the next sync after it is applied. Each account keeps its newest 2,000 results; they are personal records sent by the player's own devices, checked for shape only, and never ranked or shared.

   **Players' own characters need migration `0005_bot_characters.sql`** (table `bot_characters`). Apply it with the same `--remote` command. Until it is applied, `/api/account/characters` answers 503: characters stay in players' browsers and go to their accounts at the next sync after it is applied. Each account holds at most 24 live characters (the editor allows 12) and its newest 76 deletions, which are kept so a deletion reaches the player's other devices. They are checked for shape only and never shown to other players.

### Voice calls

Tables offer voice calls only when both relay secrets are set. Sound passes through Cloudflare's relay (Realtime TURN), so players never see each other's internet address. Migration `0016_call_usage.sql` (applied by the deploy workflow) holds the usage totals.

1. **Relay key.** In the Cloudflare dashboard, create a TURN key under Realtime, then set both values. Removing either one hides calls again.

   ```sh
   pnpm --filter @contractplay/server exec wrangler secret put TURN_KEY_ID
   pnpm --filter @contractplay/server exec wrangler secret put TURN_KEY_API_TOKEN
   ```

   With only these two set, calls are offered to admins only.
2. **Cloudflare's usage count, needed to open calls to everyone.** Create an API token with **Account Analytics: Read** and set it as `REALTIME_ANALYTICS_TOKEN`; set the account id as `REALTIME_ACCOUNT_ID`, both with `wrangler secret put`. Calls open to everyone once the count has been read, within about an hour. If it then cannot be read for a day, calls go back to admins only until it can; `/admin` shows a warning. To keep calls admin-only, set `CALLS_FOR` to `admins`, also with `wrangler secret put`.
3. **Limits.** `/admin` → **Calls** shows this month's usage and lets an admin pause all calls or change the limit (1,000 GB a month by default, Cloudflare's free allowance). Admins get an email at 70%, 90% and 98%. New joins stop at 95%, and all calls end at 98%. The allowance covers the whole Cloudflare account.

For local calls, put the relay values in the git-ignored `apps/server/.dev.vars`.

### BEN bots

Signed-in players can have the BEN engine play their custom bots in solo, and bot seats at online tables, once the Worker secrets `BEN_API_URL` and `BEN_API_KEY` are set. Without `BEN_API_URL` the choices are hidden, and nothing else changes. Setting up the service, checking it and removing it: [Running the BEN service](ben-bot-service.md). `GET /api/bots/ben` tells a signed-in player whether it is available, and `GET /api/bots/ben/{bid|lead|play}` passes one request on, up to 1,500 an hour for each account.

**Benchmarks with BEN.** A profile with the id `ben` is played by BEN (`createBenProfile`, `BEN_ENGINE_VERSION` in `packages/benchmark`). Migration `0018_ben_benchmark.sql` adds the profile and a manual cohort of BEN, Kim, Bea and Sam. Ratings belong to a profile, not a cohort, so the three built-in bots' ratings go on moving there. Three rules differ from ordinary tables:

- **No substitutes.** A failed or illegal answer is asked again every 30 seconds, and each answer may take up to a minute. After five failures in a row the job is paused; check the service, then **Resume** it in `/admin` → **Jobs**.
- **People first.** Migration `0017_ben_use.sql` notes when a person's bots last asked BEN. Benchmark tables wait until five minutes after that, and the 30-minute board limit doesn't run meanwhile. Other jobs in the queue wait too.
- **Its own limit.** Benchmark requests don't count towards anyone's 1,500 an hour.

### Human player leaderboard

Apply migrations `0012_human_player_ratings.sql` and `0013_public_player_rating_ids.sql` before the Worker serves the human leaderboard. The deploy workflow applies pending remote migrations before publishing; for a manual deploy, use the remote migration command above. The public page is `#/players` and reads `/api/players/leaderboard`; clicking a player loads `/api/players/{publicId}/history`. The table submits completed authenticated rubbers. Session evidence may include an individual assistance weight, which defaults to full weight for older rows, and a separate loss weight when AutoPlay lowered it. Rows without a loss weight use the same weight for gains and losses, so earlier results keep their ratings. Existing sessions are not backfilled, and partial rubbers already in progress at rollout are excluded. Players appear under their public account display name. The endpoints expose only names and rating facts, not account IDs, player IDs, emails, session IDs, or hand data. History is limited to the latest 100 rated sessions per player.

3. **Set the app origin.** `vars.AUTH_PUBLIC_ORIGIN` is currently `https://contractplay.niuk.workers.dev`. It must match the browser app's exact HTTPS origin, with no path, query, or fragment. Change it when enabling a custom domain; old-host sessions do not transfer across origins. Keep `AUTH_ALLOW_INSECURE_LOCALHOST` unset in production.

4. **Choose one mail provider and an approved sender.** Set `vars.AUTH_EMAIL_FROM` to a sender your provider permits. No sender is supplied by the repository, and a `workers.dev` app hostname is not a sending domain.

   - **Cloudflare Email Service:** arbitrary-recipient mail requires **Workers Paid** and an **onboarded sending domain using Cloudflare DNS**. Complete the provider's sender/DNS verification, then add `"send_email": [{ "name": "EMAIL" }]` at the top level of Wrangler configuration. This binding needs no mail API secret. Verified-destination testing on Free does not establish public-recipient readiness. See [plans](https://developers.cloudflare.com/email-service/platform/pricing/), [domain onboarding](https://developers.cloudflare.com/email-service/get-started/send-emails/), and [binding API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/).
   - **Resend fallback:** omit the `EMAIL` binding, verify an owned sending domain with Resend, set `vars.AUTH_EMAIL_PROVIDER` to `"resend"`, and set `vars.AUTH_EMAIL_FROM` to an approved address. Store the API key interactively as a Worker secret:

     ```sh
     pnpm --filter @contractplay/server exec wrangler secret put RESEND_API_KEY
     ```

     The adapter sends `{ from, to, subject, text }` to Resend's fixed HTTPS `/emails` endpoint using the secret. `EMAIL` takes precedence whenever present; a Cloudflare send failure does not automatically retry through Resend. See [domain verification](https://resend.com/docs/dashboard/domains/introduction) and [send API](https://resend.com/docs/api-reference/emails/send-email).

Keep provider keys and Cloudflare credentials out of tracked files and Wrangler `vars`. Magic-link/session values are generated at runtime; there is no additional signing-key secret to configure. The app deliberately returns the same check-email response for known/unknown addresses, throttled requests, and delivery failures, so that message alone is not a delivery check.

For local full-stack sign-in, apply local migrations, then put `AUTH_PUBLIC_ORIGIN=http://localhost:8787` and `AUTH_ALLOW_INSECURE_LOCALHOST=true` in ignored `apps/server/.dev.vars`. Set the approved sender and, if using Resend, provider/key there too; never commit that file. Run `pnpm server:dev` and use `http://localhost:8787` consistently. The static Vite server alone does not serve the auth APIs. Configured Resend development requests send real mail; opening their link must use the same local app origin.

After configuration and a checked deployment, verify real email receipt, one-time link use, reload/session restoration, linked guest seat recovery from a second browser, archive sync, and sign-out. Open emailed links in the browser you intend to sign in. Account archives retain 25 online hands and, separately, 25 solo hands on dealt or replayed deals; uploads are personal, noncompetitive records. Deleting a hand currently clears only local cache and sync restores its server copy. Solo hands from imported files, board sets or "Play this deal again", settings, the board-set library, and unfinished solo play do not sync. Do not mark live setup complete until these checks pass.

### Deploying from GitHub Actions

`.github/workflows/deploy-cloudflare.yml` runs on pushes to `main` and by manual dispatch. It installs, runs `pnpm web:verify`, applies pending remote D1 migrations, then runs `wrangler deploy` in `apps/server`. Migrations must be applied before the Worker uses their schema. Until the token secret exists the deploy step is skipped with a notice, so the workflow still passes. Pull requests do not trigger it, and the job runs only from `main`, so a manual run from another branch does nothing. It also skips the deploy, with a notice naming the missing secret, unless both secrets below are set.

To enable it:

1. In the Cloudflare dashboard, open **Account API tokens**, choose **Create Token**, and grant **Workers Scripts: Edit** and **D1: Edit** on the one account. Name it for this repository. D1 edit is required because each deploy applies pending database migrations before publishing the Worker.
2. Add two repository secrets under **Settings -> Secrets and variables -> Actions**: `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID` (shown in the dashboard). Never commit either value.

Cloudflare also publishes an official `cloudflare/wrangler-action`; this workflow runs `wrangler deploy` directly with the two environment variables instead, which Cloudflare's CI documentation describes.

### Service address; desktop and iOS builds

The Cloudflare deployment serves the app and the tables from one address, so the web app uses its own origin as the service address. The old GitHub Pages copy has no online entry because it was built with `VITE_ONLINE_URL=none`.

Online play is available in the web app only for now; desktop and iOS builds do not show it. The app recognizes the native shell and hides the online entries there whatever `VITE_ONLINE_URL` says (on Windows the shell serves the app from an http address, `http://tauri.localhost`, which is not the service). Enabling it needs the service address allowed in the app's content security policy (`connect-src` in `apps/client/src-tauri/tauri.conf.json`) and cross-origin access on the service, which is planned.

### Free-plan limits

The Worker uses SQLite-backed Durable Objects, the only kind available on the Workers Free plan. Cloudflare's published free-plan limits include 100,000 Worker requests per day, 100,000 Durable Object requests per day, 100,000 SQL rows written per day, and 10 ms of CPU time per Worker invocation. Check Cloudflare's pricing and limits pages for current values. The 10 ms CPU limit must be confirmed on the first real deployment against bot decisions, which are measured in the [design](superpowers/specs/2026-11-10-online-tables-design.md) under "Risks to check early" (about 7 ms for the first decision after a cold start in Node, about 0.05 ms on average). The service also applies its own limits: at most 100 listed and 400 unlisted tables, 10 table creations per network address per hour, at most 32 identified connections per table, at most 8 connections per network address per table, and at most 16 unidentified connections per table and 2 per address, each closed after 10 seconds.

### Attaching bridge.romaniuk.us later

Cloudflare's documentation says Workers Custom Domains support only domains that are active zones on your Cloudflare account, so `romaniuk.us` (or the subdomain's zone) would first have to be added to Cloudflare, which means using Cloudflare's name servers. A Custom Domain cannot be created on a hostname that already has a CNAME DNS record. The domain can then be attached in the dashboard or with a `routes` entry such as `{ "pattern": "bridge.romaniuk.us", "custom_domain": true }` in `apps/server/wrangler.jsonc`. This is not set up and the repository does not do it.

## CI and release workflows

- `.github/workflows/ci.yml` runs workspace checks, builds Windows and macOS installers, and builds and launches the app in an iPad simulator for pushes and pull requests.
- `.github/workflows/deploy-cloudflare.yml` deploys the Worker and web client to Cloudflare on pushes to `main` or by manual dispatch from `main` once the repository secrets exist; without them it skips the deploy. See [Online tables on Cloudflare](#online-tables-on-cloudflare).
- `.github/workflows/release.yml` builds Windows and macOS assets for `v*.*.*` tags and creates a draft GitHub release. Review installers before publishing them. Windows artifacts are unsigned. macOS uses an ad-hoc signature; it is suitable for build validation but still prompts users to allow the app and does not replace Developer ID signing and notarization.
- The first GitHub Actions run passed the workspace checks, Windows and macOS installer builds, and iPad simulator build/install/launch. See the [run summary](https://github.com/irom77/ContractPlay/actions/runs/40745554895). This checkout is Linux/WSL and cannot run those platform builds locally.

## Signing, stores, and accounts

### Windows

Unsigned installers can trigger Microsoft SmartScreen warnings and may be blocked by Smart App Control. For public distribution or Microsoft Store submission, obtain a Windows code-signing certificate and configure the `bundle.windows` signing fields or a signing command in `apps/client/src-tauri/tauri.conf.json`. Keep certificate material in GitHub Actions secrets; never commit it. The release workflow currently creates unsigned draft assets.

### macOS

The default `bundle.macOS.signingIdentity` is `-` for ad-hoc CI builds. Public direct downloads need a Developer ID Application certificate and notarization. App Store distribution uses an Apple Distribution certificate. Create and store signing/notarization credentials in protected CI secrets; replace the ad-hoc identity through CI configuration when those credentials exist.

### iOS and iPadOS

TestFlight and App Store distribution require an Apple Developer account, an app record in App Store Connect, signing certificates, and provisioning profiles. Generate an App Store Connect API key for automated uploads if desired. The repository currently does not contain Apple account credentials, signing profiles, or a store-submission workflow. App Review and store metadata remain manual release steps.

### Web

The repository has no GitHub Pages deployment workflow. Static builds can be hosted elsewhere from `apps/client/dist`; online play needs the Cloudflare deployment described above.

## Upstream platform references

- [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
- [Tauri file-system plugin and scoped permissions](https://v2.tauri.app/plugin/file-system/)
- [Tauri native dialog plugin](https://v2.tauri.app/plugin/dialog/)
- [Tauri GitHub Actions pipeline](https://v2.tauri.app/distribute/pipelines/github/)
- [Tauri macOS signing and notarization](https://v2.tauri.app/distribute/sign/macos/)
- [Tauri Windows code signing](https://v2.tauri.app/distribute/sign/windows/)
- [Tauri App Store distribution](https://v2.tauri.app/distribute/app-store/)
