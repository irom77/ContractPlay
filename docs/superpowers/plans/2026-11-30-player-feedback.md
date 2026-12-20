# Player feedback inbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let solo and online players submit bug reports and enhancement requests with a screenshot and reproducible game diagnostics to a private admin inbox.

**Architecture:** The client captures the visible table and composes privacy-safe diagnostics. A public, size-limited, rate-limited Worker endpoint stores validated reports and screenshots in D1; all listing, detail, editing, and deletion APIs require an admin. The existing `/admin` tabs gain a Feedback section.

Admins can edit a report’s title and description through PATCH /api/admin/feedback/:id. The server applies the submission text limits and preserves all other fields.

**Tech Stack:** React, TypeScript, Vite, `html-to-image`, Cloudflare Workers, D1, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-player-feedback-design.md`

## Global Constraints

- Keep `packages/core` platform-neutral.
- Never include account email, player IDs, auth/session secrets, or hidden online cards in diagnostics.
- Full PBN includes all hands and may be attached only where the client already has a revealed deal.
- Report listing, details, and screenshots must remain behind `requireAdmin`; responses use no-store headers.
- Bound report text, metadata, and screenshot data before storing; rate-limit submissions by client address through D1.
- The user-facing form discloses that screenshot and game context are shared with ContractPlay administrators.

## Review Focus

- Invalid or oversized submissions are rejected without partial records: Worker route validation tests.
- Unauthenticated and non-admin callers cannot list, inspect, or delete reports: admin route authorization tests.
- Active online reports never contain hidden cards or fabricate full PBN: diagnostic serializer tests.
- Screenshot capture failure or unsupported rendering does not block a text-only report: screenshot/dialog tests.
- A deleted or malformed report ID never exposes another report or produces a server error: Worker detail/delete tests.

---

### Task 1: Persist and serve private feedback reports

**Files:**
- Create: `apps/server/migrations/0009_feedback.sql`
- Create: `apps/server/src/feedback.ts`
- Modify: `apps/server/src/index.ts`
- Test: `apps/server/src/feedback.test.ts`

**Interfaces:**
- `POST /api/feedback` accepts `{ kind, title, description, screenshot?, diagnostics }`, returns `{ id }` with 201.
- `GET /api/admin/feedback` returns newest-first report summaries without screenshot bytes.
- `GET /api/admin/feedback/:id` returns one report including its screenshot.
- `DELETE /api/admin/feedback/:id` deletes one report and returns 204.

- [x] Write route tests for valid reports, invalid fields/image format/size, body-size limit, hashed-IP rate limit, persistence, and malformed/missing IDs.
- [x] Test list/detail/delete reject unauthenticated and non-admin callers.
- [x] Add `feedback_reports` with kind, title, description, diagnostics JSON, screenshot data URL, and created timestamp; add a newest-first index.
- [x] Implement bounded JSON parsing and validation in `feedback.ts`; limit request body to 900 KiB, title to 120 characters, description to 5,000, diagnostics to 24 KiB, screenshot to 700 KiB JPEG data URL, and allow only `bug`/`enhancement` kinds.
- [x] Rate-limit public POSTs to 20 reports per address per hour (raised from 5 on 2026-12-20 after an active tester hit it), with a clear "too many reports" message in the dialog, using hashed keys and `AuthStore.admitAuthAttempt`.
- [x] Gate `/api/admin/feedback*` with `requireAdmin`; omit screenshot in summaries and return no-store headers.
- [x] Route the endpoints from `apps/server/src/index.ts` and add the migration to server test setup.
- [x] Run `pnpm --filter @contractplay/server test` and confirm new and existing server tests pass.

### Task 2: Compose diagnostics and capture the table

**Files:**
- Create: `apps/client/src/feedback/diagnostics.ts`
- Create: `apps/client/src/feedback/diagnostics.test.ts`
- Create: `apps/client/src/feedback/screenshot.ts`
- Modify: `apps/client/package.json`, `pnpm-lock.yaml`

**Interfaces:**
- `FeedbackDiagnostics` contains app version, captured timestamp, URL, user-agent, optional table ID, hand/board number, dealer, vulnerability, phase, current actor, auction, completed/current tricks, and optional full-deal PBN.
- `soloFeedbackDiagnostics(game, handNumber, boardNumber?)` serializes the full solo deal and action history to PBN.
- `onlineFeedbackDiagnostics(view)` serializes visible online state and includes full PBN only when `view.revealed` exists; hidden hands remain absent.
- `captureTableScreenshot(): Promise<string | undefined>` captures `.game-layout` as a bounded JPEG data URL and returns undefined when capture fails.

- [x] Test solo diagnostics include deal, auction, and played cards; active online diagnostics omit unrevealed hands; revealed online diagnostics include full PBN.
- [x] Add `html-to-image` and implement screenshot capture with JPEG quality 0.65, pixel ratio capped at 1.5, and a 700 KiB data URL cap; capture failure must not block submission.

### Task 3: Add the player feedback form to solo and online tables

**Files:**
- Create: `apps/client/src/feedback/FeedbackDialog.tsx`
- Modify: `apps/client/src/App.tsx`, `apps/client/src/online/OnlineTable.tsx`, `apps/client/src/styles.css`
- Test: `apps/client/src/feedback/FeedbackDialog.test.tsx`, `apps/client/src/feedback/screenshot.test.ts`, focused additions to `App.test.tsx` and `OnlineTable.test.tsx`

**Interfaces:**
- `FeedbackDialog({ baseUrl, diagnostics, screenshot, onClose })` submits to `POST /api/feedback` with same-origin credentials.
- The dialog accepts Bug or Enhancement, a required title, and required description; it previews/removes the screenshot, explains data sharing, and preserves text after failed submission.

- [x] Test required fields, kind selection, screenshot removal, the privacy disclosure, successful submission, and failed submission preserving text.
- [x] Add a Feedback menu item in solo and online table menus; capture the screenshot before displaying the dialog and preserve game state while it is open.
- [x] Use `exportPbn` for solo's full current state and revealed online deals; encode online action history from auction/trick cards without adding hidden hands.
- [x] Show an unavailable message when no Worker service URL exists; keep the feature available in the web client.
- [x] Add responsive dialog and screenshot preview styles; leave README screenshots unchanged because their menus are closed.

### Task 4: Add the admin feedback inbox and project docs

**Files:**
- Create: `apps/client/src/admin/FeedbackAdmin.tsx`
- Modify: `apps/client/src/admin/Admin.tsx`, `apps/client/src/admin/Admin.test.tsx`, `README.md`, `TODO.md`, `CHANGES.md`

**Interfaces:**
- `FeedbackAdmin({ baseUrl, onDenied })` loads summaries, fetches detail on selection, displays screenshot and formatted diagnostics, and deletes reports.
- `/admin#feedback` selects Feedback; tabs include Players, Online tables, Feedback, Profiles, Cohorts, Jobs.

- [x] Test the Feedback tab, detail/screenshot loading, delete behavior, and admin denial handling.
- [x] Add the admin section using existing tab/API conventions; list newest reports, display category/date/title, detail text/screenshot/diagnostics, and confirm deletion.
- [x] Document the feedback flow and privacy behavior in README; complete the feedback roadmap item in TODO; add shipped behavior to CHANGES.
- [x] Run workspace checks required by `AGENTS.md`: `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm web:verify`.
- [x] Commit finished changes to `main` and push after all checks pass, as required by `AGENTS.md`.

### Follow-up: distinguish bridge decisions from app bugs

Spec: [`docs/superpowers/specs/2026-12-01-bridge-feedback-kind-design.md`](../specs/2026-12-01-bridge-feedback-kind-design.md)

- [x] Add `bridge_issue` to feedback validation, storage constraint, player form and admin inbox; migrate existing reports without data loss.
- [x] Cover acceptance, display, migration preservation and existing kinds with focused tests.
- [x] Document **Bidding or play issue** and classify the first report after reviewing its deal. Do not change bot play without evidence of an incorrect decision.
- [x] Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm web:verify`; apply the production migration and update the first report category. Commit and push `main` after checks.

### Follow-up: allow email follow-up

Spec: [`docs/superpowers/specs/2026-12-01-feedback-contact-email-design.md`](../specs/2026-12-01-feedback-contact-email-design.md)

- [x] Add an optional, validated contact email to feedback submission and persist it with migration `0011_feedback_contact_email.sql`.
- [x] Show the contact address only on the protected admin report detail, as a `mailto:` link; disclose its follow-up purpose on the form.
- [x] Test submission/storage, invalid addresses, form payload, and admin reply link.
- [x] Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm web:verify`; apply `0011_feedback_contact_email.sql` remotely; commit and push `main` after checks.
