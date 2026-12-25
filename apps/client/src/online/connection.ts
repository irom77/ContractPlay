import { PROTOCOL_VERSION } from "@contractplay/protocol";
import type { CallServerMessage, ClientMessage, RefusalReason, ServerMessage, TableMode, TableScoring, TableStyle, TableView, LobbyTable } from "@contractplay/protocol";
import type { Aggression, Deal, Seat, Vulnerability } from "@contractplay/core";
import { isNativeClient } from "../nativeFiles.js";
import type { Identity } from "./identity.js";
import type { AccountSession } from "./auth.js";

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "reload" | "gone" | "refused" | "identity-conflict" | "account-changed";
export type TableConnection = { send(message: Exclude<ClientMessage, { type: "hello" }>): void; close(): void };
export type SessionBoardInput = Readonly<{ number: number; deal: Deal; dealer: Seat; vulnerability: Vulnerability }>;
type ConnectTableInput = {
  baseUrl: string; tableId: string; onView(view: TableView): void; onRefused(reason: RefusalReason): void; onStatus(status: ConnectionStatus): void;
  /** Messages about the table's voice call, which are apart from its views. */
  onCall?(message: CallServerMessage): void;
  createSocket?: (url: string) => WebSocket;
} & ({ observer: true; identity?: never } | { observer?: false; identity: Identity | AccountSession });

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000];
const SOCKET_OPEN = 1;

/**
 * The online service origin: undefined when the build setting is "none" or the app runs in the native (Tauri) shell
 * (desktop and iOS builds do not offer online play yet), else the build-time setting, else the page origin when served over http(s).
 */
export function serviceUrl(): string | undefined {
  const configured = import.meta.env.VITE_ONLINE_URL;
  if (configured === "none") return undefined;
  if (isNativeClient()) return undefined;
  if (configured) return configured;
  return location.protocol === "http:" || location.protocol === "https:" ? location.origin : undefined;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isView = (v: unknown): v is TableView => isRecord(v) && typeof v.revision === "number";

function parseServerMessage(data: unknown): ServerMessage | undefined {
  if (typeof data !== "string") return undefined;
  let frame: unknown;
  try { frame = JSON.parse(data); } catch { return undefined; }
  if (!isRecord(frame)) return undefined;
  switch (frame.type) {
    case "view": return isView(frame.view) ? { type: "view", view: frame.view } : undefined;
    case "refused": return typeof frame.reason === "string" && (frame.view === undefined || isView(frame.view))
      ? { type: "refused", reason: frame.reason as RefusalReason, ...(isView(frame.view) ? { view: frame.view } : {}) } : undefined;
    case "reload": return { type: "reload" };
    case "gone": return { type: "gone" };
    case "identity-conflict": return { type: "identity-conflict" };
    case "account-changed": return { type: "account-changed" };
    case "callRoster": return Array.isArray(frame.people) ? frame as CallServerMessage : undefined;
    case "callSignal": return typeof frame.from === "string" && isRecord(frame.data) ? frame as CallServerMessage : undefined;
    case "callIce": return Array.isArray(frame.iceServers) && typeof frame.renewMs === "number" ? frame as CallServerMessage : undefined;
    case "callRefused": case "callEnded": return typeof frame.reason === "string" ? frame as CallServerMessage : undefined;
    default: return undefined;
  }
}

const isCallMessage = (message: ServerMessage): message is CallServerMessage => message.type.startsWith("call");

export function connectTable(input: ConnectTableInput): TableConnection {
  const url = `${input.baseUrl.replace(/^http/, "ws").replace(/\/+$/, "")}/api/tables/${encodeURIComponent(input.tableId)}/ws`;
  const createSocket = input.createSocket ?? ((target: string) => new WebSocket(target));
  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refreshTimer = setInterval(() => {
    if (!stopped && socket?.readyState === SOCKET_OPEN) socket.send(JSON.stringify({ type: "refresh" } satisfies ClientMessage));
  }, 5000);
  let attempt = 0;
  let stopped = false;

  const stop = (status?: ConnectionStatus) => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    clearInterval(refreshTimer);
    if (status) input.onStatus(status);
  };

  function open() {
    timer = undefined;
    input.onStatus(attempt === 0 ? "connecting" : "reconnecting");
    const current = createSocket(url);
    socket = current;
    current.onopen = () => {
      if (stopped || socket !== current) return;
      attempt = 0;
      // Browser WebSockets carry same-origin cookies automatically; account IDs never authenticate a socket.
      const hello: ClientMessage = input.observer
        ? { type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Observer" }
        : "secret" in input.identity
          ? { type: "hello", version: PROTOCOL_VERSION, secret: input.identity.secret, name: input.identity.name }
          : { type: "hello", version: PROTOCOL_VERSION, expectedPlayerId: input.identity.playerId, name: input.identity.displayName };
      current.send(JSON.stringify(hello));
      input.onStatus("open");
    };
    current.onmessage = (event) => {
      if (stopped || socket !== current) return;
      const message = parseServerMessage(event.data);
      if (!message) return;
      if (isCallMessage(message)) input.onCall?.(message);
      else if (message.type === "view") input.onView(message.view);
      else if (message.type === "refused") {
        input.onRefused(message.reason);
        if (message.view) input.onView(message.view);
        else { stop("refused"); current.close(); }
      }
      else { stop(message.type); current.close(); }
    };
    current.onclose = () => {
      if (stopped || socket !== current) return;
      socket = undefined;
      const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)] ?? 8000;
      attempt += 1;
      input.onStatus("reconnecting");
      timer = setTimeout(open, delay);
    };
  }

  open();

  return {
    send(message) {
      if (input.observer && message.type !== "refresh") return;
      if (stopped || !socket || socket.readyState !== SOCKET_OPEN) return;
      socket.send(JSON.stringify(message));
    },
    close() {
      stop();
      const current = socket;
      socket = undefined;
      current?.close();
    }
  };
}

export async function listTables(baseUrl: string): Promise<LobbyTable[]> {
  const response = await fetch(`${baseUrl}/api/tables`);
  if (!response.ok) throw new Error(`Listing tables failed (${response.status})`);
  return (await response.json()) as LobbyTable[];
}

/** The host renames a table from the lobby; the error is `not-allowed`, `not-found`, `unauthenticated`, `bad-request`, `failed` or `network`. */
export async function renameTable(baseUrl: string, id: string, name: string): Promise<{ name: string } | { error: string }> {
  try {
    const response = await fetch(`${baseUrl}/api/tables/${encodeURIComponent(id)}/name`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name })
    });
    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok && isRecord(body) && typeof body.name === "string") return { name: body.name };
    const errors: Record<number, string> = { 400: "bad-request", 401: "unauthenticated", 403: "not-allowed", 404: "not-found" };
    return { error: errors[response.status] ?? "failed" };
  } catch {
    return { error: "network" };
  }
}

/**
 * One bot profile's current rating, as the public leaderboard lists it; `competitorId` is `[profileId, version]` as JSON.
 * `biddingStyle` is the profile's system (missing from servers that predate it); ratings only compare within a style.
 */
export type LeaderboardRating = { competitorId: string; rating: number; deviation: number; sampleBoards: number; handsPlayed: number; eligible: boolean; biddingStyle?: TableStyle };

/** One human account's current cross-session rating, as shown on the public leaderboard. */
export type PlayerLeaderboardRating = Readonly<{
  publicId: string;
  displayName: string;
  rating: number;
  deviation: number;
  eligible: boolean;
  sessionsPlayed: number;
  rubberSessions: number;
  duplicateSessions: number;
}>;

export type PlayerRatingHistoryEntry = Readonly<{
  format: "rubber" | "duplicate";
  completedAt: number;
  outcome: "win" | "draw" | "loss";
  opponents: readonly string[];
  beforeRating: number;
  weight?: number;
  beforeDeviation: number;
  afterRating: number;
  afterDeviation: number;
}>;

export type PlayerRatingHistory = Readonly<{ displayName: string; entries: readonly PlayerRatingHistoryEntry[] }>;

export async function listLeaderboard(baseUrl: string): Promise<LeaderboardRating[]> {
  const response = await fetch(`${baseUrl}/api/benchmarks/leaderboard`);
  if (!response.ok) throw new Error(`Listing the leaderboard failed (${response.status})`);
  return ((await response.json()) as { ratings: LeaderboardRating[] }).ratings;
}

export async function listPlayerLeaderboard(baseUrl: string): Promise<PlayerLeaderboardRating[]> {
  const response = await fetch(`${baseUrl}/api/players/leaderboard`);
  if (!response.ok) throw new Error(`Listing the human leaderboard failed (${response.status})`);
  return ((await response.json()) as { ratings: PlayerLeaderboardRating[] }).ratings;
}

export async function getPlayerRatingHistory(baseUrl: string, publicId: string): Promise<PlayerRatingHistory> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/players/${encodeURIComponent(publicId)}/history`);
  if (!response.ok) throw new Error(`Loading player rating history failed (${response.status})`);
  return ((await response.json()) as { history: PlayerRatingHistory }).history;
}

export async function createTable(baseUrl: string, input: { name: string; style: TableStyle; mode?: TableMode; scoring: TableScoring; maxHands?: number; aggression?: Aggression; listed: boolean }): Promise<{ id: string } | { error: string }> {
  try {
    const response = await fetch(`${baseUrl}/api/tables`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input)
    });
    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok && isRecord(body) && typeof body.id === "string") return { id: body.id };
    if (response.status === 429 && isRecord(body) && typeof body.error === "string") return { error: body.error };
    return { error: response.status === 400 ? "bad-request" : "failed" };
  } catch {
    return { error: "network" };
  }
}

export async function createSession(baseUrl: string, input: { name: string; style: TableStyle; tableCount: number; boardCount: number; scoring: "matchpoints" | "imps"; listed: boolean; boards?: readonly SessionBoardInput[] }): Promise<{ sessionId: string; tableIds: string[] } | { error: string }> {
  try {
    const response = await fetch(`${baseUrl}/api/sessions`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input)
    });
    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok && isRecord(body) && typeof body.sessionId === "string" && Array.isArray(body.tableIds)
      && body.tableIds.every((id) => typeof id === "string")) return { sessionId: body.sessionId, tableIds: body.tableIds };
    if (response.status === 429 && isRecord(body) && typeof body.error === "string") return { error: body.error };
    return { error: response.status === 400 ? "bad-request" : "failed" };
  } catch { return { error: "network" }; }
}
