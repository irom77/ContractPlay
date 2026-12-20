import { hash, authRequestAllowed } from "./auth.js";
import { AuthStore } from "./auth-store.js";
import { requireAdmin } from "./admin-routes.js";
import { isRecord, readLimited } from "./deal-input.js";

const HOUR = 60 * 60_000;
const REPORTS_PER_HOUR = 20;
const MAX_BODY_BYTES = 900 * 1024;
const MAX_TITLE = 120;
const MAX_DESCRIPTION = 5_000;
const MAX_DIAGNOSTICS_BYTES = 24 * 1024;
const MAX_SCREENSHOT_CHARS = 700 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JPEG_DATA_URL = /^data:image\/jpeg;base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const DIAGNOSTIC_KEYS = new Set([
  "appVersion", "capturedAt", "url", "userAgent", "tableId", "handNumber", "boardNumber", "dealer",
  "vulnerability", "phase", "currentActor", "auction", "completedTricks", "currentTrick", "pbn", "visibleHands"
]);
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const missing = () => json({ error: "not-found" }, 404);

type FeedbackKind = "bug" | "enhancement" | "bridge_issue";
type FeedbackReport = {
  id: string;
  kind: FeedbackKind;
  contactEmail: string | null;
  title: string;
  description: string;
  diagnostics: string;
  screenshot: string | null;
  createdAt: number;
};

function parseText(value: unknown) {
  if (!isRecord(value)
    || typeof value.title !== "string" || value.title.trim().length < 1 || value.title.trim().length > MAX_TITLE
    || typeof value.description !== "string" || value.description.trim().length < 1 || value.description.length > MAX_DESCRIPTION) return undefined;
  return { title: value.title.trim(), description: value.description.trim() };
}

function parseReport(value: unknown): Omit<FeedbackReport, "id" | "createdAt"> | undefined {
  if (!isRecord(value) || (value.kind !== "bug" && value.kind !== "enhancement" && value.kind !== "bridge_issue")
    || !isRecord(value.diagnostics)) return undefined;
  const text = parseText(value);
  if (!text) return undefined;
  const diagnostics = Object.fromEntries(Object.entries(value.diagnostics).filter(([key]) => DIAGNOSTIC_KEYS.has(key)));
  const diagnosticsJson = JSON.stringify(diagnostics);
  if (new TextEncoder().encode(diagnosticsJson).length > MAX_DIAGNOSTICS_BYTES) return undefined;
  let screenshot: string | null = null;
  if (value.screenshot !== undefined && value.screenshot !== null) {
    if (typeof value.screenshot !== "string" || value.screenshot.length > MAX_SCREENSHOT_CHARS || !JPEG_DATA_URL.test(value.screenshot)) return undefined;
    screenshot = value.screenshot;
  }
  let contactEmail: string | null = null;
  if (value.contactEmail !== undefined && value.contactEmail !== null) {
    if (typeof value.contactEmail !== "string" || value.contactEmail.length > 254) return undefined;
    const trimmedEmail = value.contactEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) return undefined;
    contactEmail = trimmedEmail || null;
  }
  return { kind: value.kind, contactEmail, ...text, diagnostics: diagnosticsJson, screenshot };
}

async function submit(request: Request, env: Env): Promise<Response> {
  if (!authRequestAllowed(request, env)) return json({ error: "forbidden" }, 403);
  const text = await readLimited(request, MAX_BODY_BYTES);
  if (text === undefined) return json({ error: "bad-request" }, 400);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return json({ error: "bad-request" }, 400); }
  const report = parseReport(body);
  if (!report) return json({ error: "bad-request" }, 400);

  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const key = await hash(`feedback:${ip}`);
  if (!await new AuthStore(env.DB).admitAuthAttempt(key, Date.now(), HOUR, REPORTS_PER_HOUR)) return json({ error: "too-many-requests" }, 429);
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO feedback_reports (id, kind, contact_email, title, description, diagnostics_json, screenshot_data_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, report.kind, report.contactEmail, report.title, report.description, report.diagnostics,
    report.screenshot, Date.now()).run();
  return json({ id }, 201);
}

async function admin(request: Request, env: Env, path: string): Promise<Response> {
  const gate = await requireAdmin(request, env);
  if ("denied" in gate) return gate.denied;
  if (path === "/api/admin/feedback") {
    if (request.method !== "GET") return json({ error: "method-not-allowed" }, 405);
    const { results } = await env.DB.prepare(`SELECT id, kind, title, created_at AS createdAt
      FROM feedback_reports ORDER BY created_at DESC, id DESC`).all<Omit<FeedbackReport, "description" | "diagnostics" | "screenshot">>();
    return json({ reports: results });
  }
  const match = /^\/api\/admin\/feedback\/([^/]+)$/.exec(path);
  if (!match) return json({ error: "not-found" }, 404);
  const id = decodeURIComponent(match[1]!);
  if (!UUID.test(id)) return json({ error: "bad-request" }, 400);
  if (request.method === "GET") {
    const stored = await env.DB.prepare(`SELECT id, kind, contact_email AS contactEmail, title, description, diagnostics_json AS diagnostics,
      screenshot_data_url AS screenshot, created_at AS createdAt FROM feedback_reports WHERE id = ?`).bind(id).first<
      Omit<FeedbackReport, "diagnostics"> & { diagnostics: string }
    >();
    return stored ? json({ ...stored, diagnostics: JSON.parse(stored.diagnostics) }) : missing();
  }
  if (request.method === "PATCH") {
    const raw = await readLimited(request, 32 * 1024);
    let body: unknown;
    try { body = JSON.parse(raw ?? ""); } catch { return json({ error: "bad-request" }, 400); }
    const text = parseText(body);
    if (!text) return json({ error: "bad-request" }, 400);
    const result = await env.DB.prepare("UPDATE feedback_reports SET title = ?, description = ? WHERE id = ?")
      .bind(text.title, text.description, id).run();
    return result.meta.changes > 0 ? json(text) : missing();
  }
  if (request.method === "DELETE") {
    const result = await env.DB.prepare("DELETE FROM feedback_reports WHERE id = ?").bind(id).run();
    return result.meta.changes > 0 ? new Response(null, { status: 204, headers }) : missing();
  }
  return json({ error: "method-not-allowed" }, 405);
}

export async function feedbackRoute(request: Request, env: Env): Promise<Response> {
  const path = new URL(request.url).pathname;
  try {
    if (path === "/api/feedback") {
      if (request.method !== "POST") return json({ error: "method-not-allowed" }, 405);
      return await submit(request, env);
    }
    if (path === "/api/admin/feedback" || path.startsWith("/api/admin/feedback/")) return await admin(request, env, path);
    return json({ error: "not-found" }, 404);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
