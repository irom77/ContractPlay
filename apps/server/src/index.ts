import { isRubberLimit } from "@contractplay/core";
import { benchmarkOf } from "./benchmark-object.js";
import { MAX_MESSAGE_BYTES, MAX_TABLE_NAME, PROTOCOL_VERSION, TABLE_MODES, TABLE_SCORINGS, cleanName } from "@contractplay/protocol";
import type { TableMode, TableScoring, TableStyle } from "@contractplay/protocol";
import { AGGRESSIONS, SEATS } from "@contractplay/core";
import type { Aggression, Seat, Vulnerability } from "@contractplay/core";
import type { DuplicateSessionBoard } from "@contractplay/table";
import { ID_ALPHABET, LISTED_ID_LENGTH, UNLISTED_ID_LENGTH, lobbyOf } from "./lobby-object.js";
import { authenticatedAccount, authRequestAllowed, authRoute } from "./auth.js";
import { AuthStore } from "./auth-store.js";
import { adminPlayerRoute, isAdminPlayerPath, requireAdmin } from "./admin-routes.js";
import { callAdminRoute } from "./call-admin.js";
import { checkCallUsage } from "./call-usage.js";
import { ADMIN_BENCHMARK_PATH, PUBLIC_BENCHMARK_PATH, benchmarkRoute } from "./benchmark-routes.js";
import { benRoute } from "./ben-routes.js";
import { dealRoute } from "./deal-routes.js";
import { parseDeal, readLimited } from "./deal-input.js";
import { handHistoryRoute } from "./hand-history.js";
import { botResultsRoute } from "./bot-results.js";
import { charactersRoute } from "./characters.js";
import { feedbackRoute } from "./feedback.js";
import { VERIFIED_ACCOUNT_HEADER } from "./table-object.js";
import type { VerifiedAccount } from "./table-object.js";
import { PlayerRatingStore } from "./player-rating-store.js";

// The entry module may only export handlers and Durable Object classes.
export { BenchmarkObject } from "./benchmark-object.js";
export { LobbyObject } from "./lobby-object.js";
export { TableObject } from "./table-object.js";
export { SessionObject } from "./session-object.js";

const TABLE_ID = new RegExp(`^([${ID_ALPHABET}]{${LISTED_ID_LENGTH}}|[${ID_ALPHABET}]{${UNLISTED_ID_LENGTH}})$`);
const STYLES: readonly unknown[] = ["SAYC", "2/1"] satisfies TableStyle[];
const SESSION_BODY_BYTES = 128_000;
const VULNERABILITIES: readonly unknown[] = ["None", "NS", "EW", "Both"] satisfies Vulnerability[];

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Sanitizes uploaded deals: exactly thirteen distinct cards in each hand, all 52 cards unique. */
function importedBoards(value: unknown): DuplicateSessionBoard[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 32) return undefined;
  const boards: DuplicateSessionBoard[] = [];
  for (const raw of value) {
    if (!record(raw) || typeof raw.number !== "number" || !Number.isSafeInteger(raw.number) || raw.number < 1
      || !SEATS.includes(raw.dealer as Seat) || !VULNERABILITIES.includes(raw.vulnerability)) return undefined;
    const deal = parseDeal(raw.deal);
    if (!deal) return undefined;
    boards.push({ number: raw.number, deal, dealer: raw.dealer as Seat, vulnerability: raw.vulnerability as Vulnerability });
  }
  return boards;
}

async function createTable(request: Request, env: Env): Promise<Response> {
  const bad = () => Response.json({ error: "bad-request" }, { status: 400 });
  const text = await readLimited(request, MAX_MESSAGE_BYTES);
  if (text === undefined) return bad();
  let body: unknown;
  try { body = JSON.parse(text); } catch { return bad(); }
  if (typeof body !== "object" || body === null) return bad();
  const { maxHands, name: rawName, style, mode = "auction", listed, scoring = "rubber", aggression = "normal" } = body as Record<string, unknown>;
  const name = cleanName(rawName, MAX_TABLE_NAME);
  if ((maxHands !== undefined && (scoring !== "rubber" || !isRubberLimit(maxHands))) || name === undefined || !STYLES.includes(style) || !(TABLE_MODES as readonly unknown[]).includes(mode) || typeof listed !== "boolean" || !(TABLE_SCORINGS as readonly unknown[]).includes(scoring)
    || !(AGGRESSIONS as readonly unknown[]).includes(aggression)) return bad();
  // the raw address goes over the internal binding only; the lobby keeps just a salted hash of it
  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const result = await lobbyOf(env).createTable({ name, style: style as TableStyle, mode: mode as TableMode, scoring: scoring as TableScoring, ...(isRubberLimit(maxHands) ? { maxHands } : {}), aggression: aggression as Aggression, listed }, address);
  return "error" in result ? Response.json(result, { status: 429 }) : Response.json(result, { status: 201 });
}

async function createSession(request: Request, env: Env): Promise<Response> {
  const text = await readLimited(request, SESSION_BODY_BYTES);
  if (text === undefined) return Response.json({ error: "bad-request" }, { status: 400 });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return Response.json({ error: "bad-request" }, { status: 400 }); }
  if (typeof body !== "object" || body === null) return Response.json({ error: "bad-request" }, { status: 400 });
  const data = body as Record<string, unknown>;
  const name = cleanName(data.name, MAX_TABLE_NAME);
  const tableCount = typeof data.tableCount === "number" ? data.tableCount : NaN;
  const boardCount = typeof data.boardCount === "number" ? data.boardCount : NaN;
  const boards = data.boards === undefined ? undefined : importedBoards(data.boards);
  if (name === undefined || !STYLES.includes(data.style) || typeof data.listed !== "boolean"
    || !Number.isInteger(tableCount) || !Number.isInteger(boardCount)
    || tableCount < 2 || tableCount > 8 || boardCount < 1 || boardCount > 32
    || (data.boards !== undefined && (boards === undefined || boards.length !== boardCount))
    || (data.scoring !== "matchpoints" && data.scoring !== "imps")) return Response.json({ error: "bad-request" }, { status: 400 });
  const result = await lobbyOf(env).createSession({ name, style: data.style as TableStyle, listed: data.listed,
    tableCount, boardCount, scoring: data.scoring, ...(boards ? { boards } : {}) }, request.headers.get("CF-Connecting-IP") ?? "unknown");
  if ("error" in result) return Response.json(result, { status: result.error === "bad-request" ? 400 : 429 });
  return Response.json(result, { status: 201 });
}

/** The signed-in caller's player ids (the account's own and every linked guest's), or none when signed out. */
async function callerPlayers(request: Request, env: Env): Promise<string[]> {
  const account = await authenticatedAccount(request, env);
  if (!account) return [];
  return [account.primaryPlayerId, ...await new AuthStore(env.DB).playerIdsForAccount(account.id)];
}

/** The lobby's list; a signed-in caller's own tables are marked so the lobby offers Rename. A failed sign-in check lists plainly. */
async function listTables(request: Request, env: Env): Promise<Response> {
  const players = await callerPlayers(request, env).catch(() => []);
  return Response.json(await lobbyOf(env).list(players));
}

/** The host renames their table from the lobby: `POST /api/tables/:id/name` with `{ name }`. */
async function renameTable(request: Request, env: Env, rawId: string): Promise<Response> {
  if (request.method !== "POST") return Response.json({ error: "method not allowed" }, { status: 405 });
  let players: string[];
  try { players = await callerPlayers(request, env); }
  catch { return Response.json({ error: "unavailable" }, { status: 503 }); }
  if (!players.length) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const id = rawId.toUpperCase();
  if (!TABLE_ID.test(id)) return Response.json({ error: "not-found" }, { status: 404 });
  const text = await readLimited(request, MAX_MESSAGE_BYTES);
  let body: unknown;
  try { body = text === undefined ? undefined : JSON.parse(text); } catch { body = undefined; }
  const name = record(body) ? cleanName(body.name, MAX_TABLE_NAME) : undefined;
  if (name === undefined) return Response.json({ error: "bad-request" }, { status: 400 });
  const result = await env.TABLES.get(env.TABLES.idFromName(id)).renameBy(players, name);
  if (result === "gone") return Response.json({ error: "not-found" }, { status: 404 });
  if (result === "not-allowed") return Response.json({ error: "not-allowed" }, { status: 403 });
  return Response.json({ name });
}

/** A socket for an id that cannot exist: answers `gone` and closes. */
function goneSocket(): Response {
  const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
  server.accept();
  server.send(JSON.stringify({ type: "gone" }));
  server.close(1000, "gone");
  return new Response(null, { status: 101, webSocket: client });
}

async function connectTable(request: Request, env: Env, id: string): Promise<Response> {
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("expected a WebSocket", { status: 426 });
  // ids are matched case-insensitively: a link typed in lower case still finds the table
  id = id.toUpperCase();
  if (!TABLE_ID.test(id)) return goneSocket();
  if (request.headers.has("Cookie") && env.AUTH_PUBLIC_ORIGIN && !authRequestAllowed(request, env)) return new Response("forbidden", { status: 403 });
  const headers = new Headers(request.headers);
  // This header is internal authority, never a caller assertion. Query parameters are never consulted.
  headers.delete(VERIFIED_ACCOUNT_HEADER);
  try {
    const account = await authenticatedAccount(request, env);
    if (account) headers.set(VERIFIED_ACCOUNT_HEADER, JSON.stringify({ id: account.id,
      primaryPlayerId: account.primaryPlayerId, displayName: account.displayName } satisfies VerifiedAccount));
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
  headers.delete("Cookie");
  return env.TABLES.get(env.TABLES.idFromName(id)).fetch(new Request(request, { headers }));
}

export default {
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    // Neither job may keep the other from running.
    const [benchmark, calls] = await Promise.allSettled([benchmarkOf(env).enqueueDue(controller.scheduledTime), checkCallUsage(env, controller.scheduledTime)]);
    if (calls.status === "rejected") console.error("calls: usage check failed", calls.reason);
    if (benchmark.status === "rejected") throw benchmark.reason;
  },
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/api/account/online-hands" || path.startsWith("/api/account/online-hands/")) return handHistoryRoute(request, env);
    if (path === "/api/account/bot-results" || path.startsWith("/api/account/bot-results/")) return botResultsRoute(request, env);
    if (path === "/api/account/characters" || path.startsWith("/api/account/characters/")) return charactersRoute(request, env);
    if (path === "/api/players/leaderboard") {
      const headers = { "Cache-Control": "no-store" };
      if (request.method !== "GET") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
      if (!authRequestAllowed(request, env)) return Response.json({ error: "forbidden" }, { status: 403, headers });
      const limits = url.searchParams.getAll("limit");
      if (limits.length > 1 || (limits[0] !== undefined && (!/^\d+$/.test(limits[0]) || Number(limits[0]) < 1 || Number(limits[0]) > 100))) {
        return Response.json({ error: "bad-request" }, { status: 400, headers });
      }
      try {
        return Response.json({ ratings: await new PlayerRatingStore(env.DB).listLeaderboard(limits[0] === undefined ? 100 : Number(limits[0])) }, { headers });
      } catch {
        return Response.json({ error: "unavailable" }, { status: 503, headers });
      }
    }
    const playerRatingHistory = /^\/api\/players\/([a-f0-9]{32})\/history$/.exec(path);
    if (playerRatingHistory) {
      const headers = { "Cache-Control": "no-store" };
      if (request.method !== "GET") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
      if (!authRequestAllowed(request, env)) return Response.json({ error: "forbidden" }, { status: 403, headers });
      try {
        const history = await new PlayerRatingStore(env.DB).getPlayerHistory(playerRatingHistory[1]!);
        return history ? Response.json({ history }, { headers }) : Response.json({ error: "not-found" }, { status: 404, headers });
      } catch {
        return Response.json({ error: "unavailable" }, { status: 503, headers });
      }
    }
    if (path === "/api/feedback" || path === "/api/admin/feedback" || path.startsWith("/api/admin/feedback/")) return feedbackRoute(request, env);
    if (path.startsWith("/api/deals/")) return dealRoute(request, env);
    if (path === "/api/bots/ben" || path.startsWith("/api/bots/ben/")) return benRoute(request, env);
    if (path.startsWith("/api/auth/")) return authRoute(request, env, ctx);
    if (path === ADMIN_BENCHMARK_PATH || path.startsWith(`${ADMIN_BENCHMARK_PATH}/`)) return benchmarkRoute(request, env, true);
    if (path === PUBLIC_BENCHMARK_PATH || path.startsWith(`${PUBLIC_BENCHMARK_PATH}/`)) return benchmarkRoute(request, env, false);
    if (path === "/api/health") return Response.json({ ok: true, protocol: PROTOCOL_VERSION });
    if (path === "/admin" && (request.method === "GET" || request.method === "HEAD")) {
      return env.ASSETS.fetch(new Request(new URL("/", url), { method: request.method, headers: request.headers }));
    }
    if (path === "/api/admin/calls") return callAdminRoute(request, env);
    if (isAdminPlayerPath(path)) return adminPlayerRoute(request, env);
    if (path === "/api/admin/tables" || path.startsWith("/api/admin/tables/")) {
      const gate = await requireAdmin(request, env);
      if ("denied" in gate) return gate.denied;
    }
    if (path === "/api/admin/tables") {
      if (request.method === "GET") return Response.json({ tables: await lobbyOf(env).listAll() });
      return new Response("method not allowed", { status: 405 });
    }
    const adminTable = /^\/api\/admin\/tables\/([^/]+)$/.exec(path);
    if (adminTable) {
      if (request.method !== "DELETE") return new Response("method not allowed", { status: 405 });
      const rawId = adminTable[1]!.toUpperCase();
      if (!TABLE_ID.test(rawId)) return Response.json({ error: "bad-request" }, { status: 400 });
      const response = await env.TABLES.get(env.TABLES.idFromName(rawId)).fetch("https://table/_admin/delete", { method: "DELETE" });
      if (response.status === 409) return Response.json({ error: "benchmark-managed" }, { status: 409 });
      return response.status === 204 ? response : Response.json({ error: "not-found" }, { status: 404 });
    }
    if (path === "/api/tables") {
      if (request.method === "GET") return listTables(request, env);
      if (request.method === "POST") return createTable(request, env);
      return Response.json({ error: "method not allowed" }, { status: 405 });
    }
    if (path === "/api/sessions") {
      if (request.method === "POST") return createSession(request, env);
      return Response.json({ error: "method not allowed" }, { status: 405 });
    }
    const tableName = /^\/api\/tables\/([^/]+)\/name$/.exec(path);
    if (tableName) return renameTable(request, env, tableName[1]!);
    const socket = /^\/api\/tables\/([^/]+)\/ws$/.exec(path);
    if (socket) return connectTable(request, env, socket[1]!);
    if (path.startsWith("/api/")) return Response.json({ error: "not found" }, { status: 404 });
    return env.ASSETS.fetch(request);
  }
} satisfies ExportedHandler<Env>;
