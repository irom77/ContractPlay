import { env } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import authMigration from "../migrations/0001_auth.sql?raw";
import rateMigration from "../migrations/0002_auth_rate_limits.sql?raw";
import adminMigration from "../migrations/0007_admin_accounts.sql?raw";
import feedbackMigration from "../migrations/0009_feedback.sql?raw";
import contactEmailMigration from "../migrations/0011_feedback_contact_email.sql?raw";
import bridgeIssueMigration from "../migrations/0010_feedback_bridge_issue.sql?raw";
import { hash } from "./auth.js";
import { AuthStore } from "./auth-store.js";
import worker from "./index.js";

const origin = "https://bridge.example";
const adminToken = "a".repeat(43);
const memberToken = "b".repeat(43);
const auth = new AuthStore(env.DB);
let adminId: string;

const settings = () => ({ ...env, AUTH_PUBLIC_ORIGIN: origin, BENCHMARK_ADMIN_ACCOUNT_IDS: adminId });
function call(path: string, init: RequestInit = {}, options: { token?: string; ip?: string } = {}) {
  return worker.fetch(new Request(`${origin}${path}`, { ...init, headers: {
    Origin: origin, ...(options.ip ? { "CF-Connecting-IP": options.ip } : {}),
    ...(options.token ? { Cookie: `__Host-contractplay_session=${options.token}` } : {}), ...init.headers
  } }), settings() as Env);
}
const report = (overrides: Record<string, unknown> = {}) => ({
  kind: "bug", title: "Auction stopped", description: "The table stopped after my call.",
  screenshot: "data:image/jpeg;base64,Zm9v", diagnostics: { phase: "auction", handNumber: 4 }, ...overrides
});
const submit = (body: unknown, ip = "192.0.2.1") => call("/api/feedback", { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, { ip });

beforeAll(async () => {
  for (const sql of [authMigration, rateMigration, adminMigration, feedbackMigration]) {
    await env.DB.exec(sql.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
  }
});

beforeEach(async () => {
  await env.DB.batch(["feedback_reports", "auth_rate_limits", "sessions", "account_player_identities", "accounts"]
    .map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  const now = Date.now();
  const admin = await auth.getOrCreateAccount("admin@example.test", "Admin", now);
  const member = await auth.getOrCreateAccount("member@example.test", "Member", now);
  adminId = admin.id;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sessions (session_hash, account_id, expires_at) VALUES (?, ?, ?)").bind(await hash(adminToken), admin.id, now + 60_000),
    env.DB.prepare("INSERT INTO sessions (session_hash, account_id, expires_at) VALUES (?, ?, ?)").bind(await hash(memberToken), member.id, now + 60_000)
  ]);
});

describe("feedback report intake", () => {
  it("preserves existing reports while expanding the allowed kinds", async () => {
    await env.DB.prepare(`INSERT INTO feedback_reports (id, kind, title, description, diagnostics_json, created_at)
      VALUES (?, 'bug', 'Old report', 'Keep this report', '{}', 1)`).bind("old-report").run();
    await env.DB.exec(bridgeIssueMigration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
    await env.DB.exec(contactEmailMigration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
    expect(await env.DB.prepare("SELECT kind, title FROM feedback_reports WHERE id = 'old-report'").first())
      .toEqual({ kind: "bug", title: "Old report" });
    await env.DB.prepare(`INSERT INTO feedback_reports (id, kind, title, description, diagnostics_json, created_at)
      VALUES (?, 'bridge_issue', 'Lead choice', 'Review this lead', '{}', 2)`).bind("bridge-report").run();
    expect((await env.DB.prepare("SELECT kind FROM feedback_reports WHERE id = 'bridge-report'").first<{ kind: string }>())?.kind)
      .toBe("bridge_issue");
  });

  it("stores a valid report and keeps the screenshot out of the admin summary", async () => {
    const response = await submit(report({ contactEmail: "ann@example.com" }));
    expect(response.status).toBe(201);
    const { id } = await response.json() as { id: string };

    const list = await call("/api/admin/feedback", {}, { token: adminToken });
    expect(list.status).toBe(200);
    expect(list.headers.get("Cache-Control")).toBe("no-store");
    const body = await list.json() as { reports: Array<Record<string, unknown>> };
    expect(body.reports).toEqual([expect.objectContaining({ id, kind: "bug", title: "Auction stopped" })]);
    expect(body.reports[0]).not.toHaveProperty("screenshot");
    const detail = await call(`/api/admin/feedback/${id}`, {}, { token: adminToken });
    expect(await detail.json()).toEqual(expect.objectContaining({ id, contactEmail: "ann@example.com", screenshot: "data:image/jpeg;base64,Zm9v" }));
  });

  it("accepts a report about a bidding or play decision", async () => {
    const response = await submit(report({ kind: "bridge_issue", title: "Opening lead" }));
    expect(response.status).toBe(201);
    const { id } = await response.json() as { id: string };
    const detail = await call(`/api/admin/feedback/${id}`, {}, { token: adminToken });
    expect(await detail.json()).toEqual(expect.objectContaining({ kind: "bridge_issue", title: "Opening lead" }));
  });

  it("rejects invalid kinds and non-JPEG screenshot data", async () => {
    expect((await submit(report({ kind: "question" }))).status).toBe(400);
    expect((await submit(report({ contactEmail: "not-an-email" }), "192.0.2.4")).status).toBe(400);
    expect((await submit(report({ screenshot: "data:image/png;base64,Zm9v" }), "192.0.2.2")).status).toBe(400);
    expect((await submit(report({ screenshot: `data:image/jpeg;base64,${"A".repeat(700 * 1024 + 4)}` }), "192.0.2.3")).status).toBe(400);
    expect((await env.DB.prepare("SELECT COUNT(*) AS count FROM feedback_reports").first<{ count: number }>())?.count).toBe(0);
  });

  it("rejects request bodies over the configured size limit", async () => {
    const oversized = report({ extra: "x".repeat(930_000) });
    expect((await submit(oversized)).status).toBe(400);
  });

  it("limits each address to twenty reports per hour", async () => {
    const responses = [];
    for (let index = 0; index < 21; index += 1) responses.push(await submit(report({ title: `Report ${index}` }), "192.0.2.8"));
    expect(responses.map((response) => response.status)).toEqual([...Array(20).fill(201), 429]);
  });
});

describe("feedback admin access", () => {
  it("requires admin access for listing, detail, editing, and deletion", async () => {
    const created = await submit(report());
    const { id } = await created.json() as { id: string };
    const path = `/api/admin/feedback/${id}`;
    for (const init of [{}, { token: memberToken }]) {
      expect((await call("/api/admin/feedback", {}, init)).status).toBe(init.token ? 403 : 401);
      expect((await call(path, {}, init)).status).toBe(init.token ? 403 : 401);
      expect((await call(path, { method: "PATCH", body: JSON.stringify(report()) }, init)).status).toBe(init.token ? 403 : 401);
      expect((await call(path, { method: "DELETE" }, init)).status).toBe(init.token ? 403 : 401);
    }
  });

  it("rejects malformed ids and answers missing reports with not found", async () => {
    expect((await call("/api/admin/feedback/nope", {}, { token: adminToken })).status).toBe(400);
    expect((await call("/api/admin/feedback/00000000-0000-4000-8000-000000000000", {}, { token: adminToken })).status).toBe(404);
    expect((await call("/api/admin/feedback/00000000-0000-4000-8000-000000000000", { method: "DELETE" }, { token: adminToken })).status).toBe(404);
  });

  it("validates edits and updates only the report text", async () => {
    const { id } = await (await submit(report({ contactEmail: "player@example.test" }))).json() as { id: string };
    const path = `/api/admin/feedback/${id}`;
    const admin = { token: adminToken };
    const before = await (await call(path, {}, admin)).json() as object;
    const patch = (body: unknown) => call(path, { method: "PATCH", body: JSON.stringify(body) }, admin);
    expect((await patch(report({ title: " " }))).status).toBe(400);
    expect((await patch(report({ description: "a".repeat(5001) }))).status).toBe(400);
    const edited = { title: "Auction froze", description: "After a pass." };
    const response = await patch({ ...edited, title: " Auction froze ", contactEmail: null, screenshot: null });
    expect(await response.json()).toEqual(edited);
    expect(await (await call(path, {}, admin)).json()).toEqual({ ...before, ...edited });
    await call(path, { method: "DELETE" }, admin);
    expect((await patch(edited)).status).toBe(404);
  });

  it("deletes a report only for an admin", async () => {
    const created = await submit(report());
    const { id } = await created.json() as { id: string };
    expect((await call(`/api/admin/feedback/${id}`, { method: "DELETE" }, { token: adminToken })).status).toBe(204);
    expect((await call(`/api/admin/feedback/${id}`, {}, { token: adminToken })).status).toBe(404);
  });
});
