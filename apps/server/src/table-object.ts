import { DurableObject } from "cloudflare:workers";
import { MAX_MESSAGE_BYTES, MAX_SIGNAL_BYTES, PROTOCOL_VERSION, parseClientMessage } from "@contractplay/protocol";
import type { CallClientMessage, CallEndReason, CallRefusal, ClientMessage, ServerMessage, TableMode, TableScoring, TableStyle, TableSummary } from "@contractplay/protocol";
import { botCharacter, SEATS, summarizeRubber, type Aggression, type GameAction, type Seat } from "@contractplay/core";
import { BEN_PROFILE_ID, BENCHMARK_ENGINE_VERSION, runsHere, type BenchmarkTableAssignment } from "@contractplay/benchmark";
import { benchmarkOf } from "./benchmark-object.js";
import { BenchmarkStore } from "./benchmark-store.js";
import { benRest, type BenHealth, type BenTransport } from "@contractplay/bots";
import { activeTable, benToAct, BOT_PAUSE_MS, botToAct, botWake, chooseBotAction, dealBotSessionHand, dealsNow, createTable, isReplayHand, nextWake, observerViewFor, reduce, replayVulnerability, seatSessionBots, sessionWeights, summaryOf, viewFor } from "@contractplay/table";
import type { Outcome, PlayerId, TableEvent, TableState } from "@contractplay/table";
import { lobbyOf } from "./lobby-object.js";
import { AuthStore } from "./auth-store.js";
import { DealArchive } from "./deal-archive.js";
import type { Account } from "./auth-store.js";
import { PlayerRatingStore } from "./player-rating-store.js";
import type { PlayerSessionOutcome } from "./player-ratings.js";
import { hash } from "./auth.js";
import { admitBen, askBen, BEN_BENCHMARK_WAIT_MS, peoplePlayBen } from "./ben.js";
import { callsOpenTo, callStop, CallUsageStore, mayCall } from "./call-usage.js";
import { CALL_JOINS_PER_HOUR, callSeat, publicCallId, RENEW_AFTER_MS, rosterOf, SIGNAL_WINDOW_MS, SIGNALS_PER_WINDOW, WindowLimit, type CallPlace } from "./table-call.js";
import { issueRelay, RELAY_RENEW_MS, RELAY_TTL_MS, revokeRelay } from "./turn.js";

/** Only read on the internal TABLES binding; the Worker always removes public values. */
export const VERIFIED_ACCOUNT_HEADER = "X-ContractPlay-Account";
export type VerifiedAccount = Pick<Account, "id" | "primaryPlayerId" | "displayName">;

const STATE_KEY = "state";
const REPORTED_HAND = "benchmarkReportedHand";
const PENDING_PLAYER_RESULT = "pendingPlayerRatingResult:";
/** Each relay password issued, until it is cancelled or expires: `relay:<call id>:<username>` → when it expires. */
const RELAY_PASSWORD = "relay:";
/** BEN's recent failures, stored so that a table put to sleep still leaves a failing BEN alone. */
const BEN_HEALTH = "benHealth";
/** When a benchmark table may ask BEN again, and how often in a row BEN has failed it. */
const BEN_HOLD = "benHold";
type BenHold = { until: number; failures: number };
/** A benchmark table looks this often whether BEN is free, or back. After this many failures in a row its job is paused. */
const BEN_RETRY_MS = 30_000, BEN_TRIES = 5;
/** How many people this table last reported in its call. */
const CALL_PEOPLE = "callPeople";
const HOUR_MS = 3_600_000;
/** A password Cloudflare did not cancel is tried again this often until it expires. */
const RELAY_RETRY_MS = 60_000;
const PLAYER_RESULT_RETRY_MS = 10_000;
/** Bump when the executable built-in bidding/play strategy changes. */
const isFinished = (state: TableState): boolean => state.game?.phase === "complete" || state.game?.phase === "passed-out";
/** Most open sockets one table accepts that have completed `hello`. */
export const MAX_SOCKETS_PER_TABLE = 32;
/** Most open sockets one table holds that have not completed `hello` yet. */
export const MAX_PENDING_SOCKETS = 16;
/** Most sockets one client IP may hold on one table that have not completed `hello` yet. */
export const MAX_PENDING_PER_IP = 2;
/** Most open sockets one table accepts from one client IP, pending and identified together. */
export const MAX_SOCKETS_PER_IP = 8;
/** A socket that has not completed `hello` this long after it was accepted is closed. */
export const HELLO_TIMEOUT_MS = 10_000;
/**
 * While connections are counted, the alarm fires at least this often, so counts left by sockets
 * lost in a restart are reconciled (and the table can expire) even if no client comes back.
 */
const RECONCILE_MS = 3_600_000;

/**
 * Kept on each socket so it survives hibernation: the client IP (used only for the per-IP cap; it
 * never reaches the table state, a client, the lobby, or a log), when the socket was accepted, and,
 * once `hello` completed, the player and name.
 */
type Attachment = { ip: string; acceptedAt: number; account?: VerifiedAccount; player?: PlayerId; name?: string; role?: "observer";
  /** This player may use the table's call, and their place in it. Call membership is never table state. */
  calls?: true; call?: CallPlace };
type Identity = { player: PlayerId; name: string };

/** A float in [0, 1) from the platform's cryptographic source; deals must not be predictable. */
function secureRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
}

/** Player id: lowercase hex SHA-256 of the device secret. */
async function playerIdOf(secret: string): Promise<PlayerId> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const attachmentOf = (ws: WebSocket): Attachment | undefined => (ws.deserializeAttachment() as Attachment | null) ?? undefined;

/** The socket's player once `hello` completed. */
function identityOf(ws: WebSocket): Identity | undefined {
  const attachment = attachmentOf(ws);
  return attachment?.role === "observer" || attachment?.player === undefined ? undefined : { player: attachment.player, name: attachment.name ?? "" };
}

/** Whether BEN is still to act in the same position. Every call, card, take-back and deal makes a new game. */
const sameTurn = (before: TableState, now: TableState): boolean => now.game === before.game && botToAct(now) === botToAct(before) && benToAct(now) === benToAct(before);

/** Established observers consume socket limits but never count as table players. */
const observerOf = (ws: WebSocket): boolean => attachmentOf(ws)?.role === "observer";
const isCallMessage = (message: ClientMessage): message is CallClientMessage => message.type.startsWith("call");
const establishedOf = (ws: WebSocket): boolean => observerOf(ws) || identityOf(ws) !== undefined;

function send(ws: WebSocket, message: ServerMessage): void {
  try { ws.send(JSON.stringify(message)); } catch { /* socket already closing */ }
}

/** The raw `version` of a first frame that claims to be a hello, read before full validation. */
function helloVersion(text: string): unknown {
  try {
    const data: unknown = JSON.parse(text);
    if (typeof data === "object" && data !== null && (data as { type?: unknown }).type === "hello") return (data as { version?: unknown }).version;
  } catch { /* not JSON */ }
  return undefined;
}

/**
 * One table: stores its state, runs every event through `reduce`, and sends each connection
 * `viewFor` its own player. No table rules live here.
 */
export class TableObject extends DurableObject<Env> {
  /** undefined: not read from storage yet; null: no such table. */
  private state: TableState | null | undefined;
  /** The call roster as last sent; unknown after hibernation, when it is simply sent once more. */
  private sentRoster: string | undefined;
  /** Numbers joins, so an answer from Cloudflare to one the player has since left is not taken for a later one. */
  private joins = 0;
  /** When to try again to cancel leftover relay passwords; undefined while there are none. */
  private relayRetryAt: number | undefined;
  /** The turn BEN is thinking about, so it can be dropped once the table has moved on. */
  private benTurn: { state: TableState; dropped: AbortController } | undefined;
  private readonly signals = new WindowLimit(SIGNALS_PER_WINDOW, SIGNAL_WINDOW_MS);

  /** Creates the table; undefined when one already exists under this id. */
  async create(input: { id: string; name: string; style: TableStyle; mode?: TableMode; scoring?: TableScoring; maxHands?: number; aggression?: Aggression; listed: boolean }): Promise<TableSummary | undefined> {
    if (await this.load()) return undefined;
    const state = createTable({ ...input, at: Date.now() });
    await this.save(state);
    return summaryOf(state);
  }

  async createBenchmark(input: { id: string; jobId: string; tableIndex: number; sessionId: string; name: string;
    style: TableStyle; boardSource: "generated" | "imported"; assignment: BenchmarkTableAssignment }): Promise<TableSummary> {
    const existing = await this.load();
    if (existing) {
      if (existing.benchmark?.jobId !== input.jobId || existing.benchmark.tableIndex !== input.tableIndex) throw new Error("Table ID collision");
      return summaryOf(existing);
    }
    const characters = {} as Record<Seat, string>;
    const profiles = {} as Record<Seat, { profileId: string; version: string }>;
    for (const seat of SEATS) {
      const profile = input.assignment[seat];
      const bot = botCharacter(profile.profileId);
      const known = profile.profileId === BEN_PROFILE_ID || (bot?.skill === profile.skill && bot.aggression === profile.aggression);
      if (!known || !runsHere(profile) || input.style !== profile.biddingStyle) throw new Error("Unsupported benchmark profile");
      characters[seat] = profile.profileId;
      profiles[seat] = { profileId: profile.profileId, version: profile.version };
    }
    const fresh = { ...createTable({ ...input, scoring: "duplicate", listed: input.boardSource === "generated", at: Date.now() }),
      benchmark: { jobId: input.jobId, tableIndex: input.tableIndex, profiles, engineVersion: BENCHMARK_ENGINE_VERSION, boardSource: input.boardSource }, sessionId: input.sessionId };
    const out = seatSessionBots(fresh, characters);
    if (out.refused) throw new Error("Could not seat benchmark profiles");
    await this.save(out.state);
    return summaryOf(out.state);
  }

  async startBenchmarkBoard(boardIndex: number): Promise<boolean> {
    const state = await this.load();
    if (!Number.isSafeInteger(boardIndex) || boardIndex < 0 || !state?.sessionId || state.benchmark?.engineVersion !== BENCHMARK_ENGINE_VERSION) return false;
    if (state.handNumber > boardIndex) {
      // The coordinator is running this job again, so BEN gets another chance.
      if ((await this.ctx.storage.get<BenHold>(BEN_HOLD))?.until === Infinity) await this.ctx.storage.delete(BEN_HOLD);
      if (await this.ctx.storage.getAlarm() === null) await this.arm(state);
      await this.publishBenchmarkState(state);
      return true;
    }
    const board = await this.env.SESSIONS.get(this.env.SESSIONS.idFromName(state.sessionId)).boardFor(state.id, boardIndex);
    if (!board) return false;
    const current = await this.load();
    if (!current) return false;
    if (current.handNumber > boardIndex) {
      await this.publishBenchmarkState(current);
      return true;
    }
    const out = dealBotSessionHand(current, { ...board, index: boardIndex }, Date.now());
    if (out.refused) return false;
    await this.save(out.state);
    await this.publishBenchmarkState(out.state);
    return true;
  }

  private async publishBenchmarkState(state: TableState): Promise<void> {
    const broadcasted = await this.ctx.storage.get<number>("benchmark:publishedBroadcast") ?? 0;
    if (broadcasted < state.handNumber) {
      try {
        await this.broadcast(state);
        await this.ctx.storage.put("benchmark:publishedBroadcast", state.handNumber);
      } catch (error) {
        console.error("benchmark table broadcast failed", state.id, state.handNumber, error);
      }
    }
    const listed = await this.ctx.storage.get<number>("benchmark:publishedLobby") ?? 0;
    if (listed < state.handNumber) {
      try {
        await this.lobby().update(summaryOf(state));
        await this.ctx.storage.put("benchmark:publishedLobby", state.handNumber);
      } catch (error) {
        console.error("benchmark lobby publication failed", state.id, state.handNumber, error);
      }
    }
  }

  /** The benchmark job this table plays for, so an admin watching it can stop that job; undefined for other tables. */
  async benchmarkJobId(): Promise<string | undefined> {
    return (await this.load())?.benchmark?.jobId;
  }

  async deleteBenchmark(jobId: string): Promise<TableSummary | undefined> {
    const state = await this.load();
    if (!state) return;
    if (state.benchmark?.jobId !== jobId) return state.listed ? summaryOf(state) : undefined;
    await this.erase();
  }

  /** Used only while the lobby is assembling a new multi-table duplicate session. */
  async bindSession(sessionId: string): Promise<TableSummary | undefined> {
    const state = await this.load();
    if (!state || state.sessionId || state.handNumber !== 0) return undefined;
    const bound = { ...state, scoring: "duplicate" as const, sessionId };
    await this.save(bound);
    return summaryOf(bound);
  }

  /**
   * Renames the table for its host, who is one of `players` (the signed-in caller's player ids), as the lobby's Rename
   * does without a table connection. The rename then reaches the table and the lobby like one sent from a seat.
   */
  async renameBy(players: readonly PlayerId[], name: string): Promise<"renamed" | "not-allowed" | "gone"> {
    const state = await this.load();
    if (!state) return "gone";
    if (state.host === undefined || !players.includes(state.host)) return "not-allowed";
    const out = await this.dispatch({ type: "message", player: state.host, message: { type: "rename", name }, at: Date.now() });
    return out.expired ? "gone" : out.refused ? "not-allowed" : "renamed";
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === "/_admin/delete") {
      if (request.method !== "DELETE") return new Response("method not allowed", { status: 405 });
      if ((await this.load())?.benchmark) return new Response("Managed by the benchmark coordinator", { status: 409 });
      return await this.deleteAdmin() ? new Response(null, { status: 204 }) : new Response(null, { status: 404 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("expected a WebSocket", { status: 426 });
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const open = this.openSockets();
    const pending = open.filter((ws) => !establishedOf(ws));
    const fromIp = open.filter((ws) => attachmentOf(ws)?.ip === ip).length;
    const pendingFromIp = pending.filter((ws) => attachmentOf(ws)?.ip === ip).length;
    if (pending.length >= MAX_PENDING_SOCKETS || open.length - pending.length >= MAX_SOCKETS_PER_TABLE
      || fromIp >= MAX_SOCKETS_PER_IP || pendingFromIp >= MAX_PENDING_PER_IP) {
      return Response.json({ error: "too-many-connections" }, { status: 429 });
    }
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    const acceptedAt = Date.now();
    const verified = request.headers.get(VERIFIED_ACCOUNT_HEADER);
    const account = verified ? JSON.parse(verified) as VerifiedAccount : undefined;
    server.serializeAttachment({ ip, acceptedAt, ...(account ? { account } : {}) } satisfies Attachment);
    // only ever bring the alarm earlier for the new hello deadline, so a connection never delays a due wake
    const deadline = acceptedAt + HELLO_TIMEOUT_MS;
    const current = await this.ctx.storage.getAlarm();
    if (current === null || deadline < current) await this.ctx.storage.setAlarm(deadline);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return this.closeSocket(ws, 1003, "text frames only");
    if (new TextEncoder().encode(message).length > (attachmentOf(ws)?.call ? MAX_SIGNAL_BYTES : MAX_MESSAGE_BYTES)) return this.closeSocket(ws, 1009, "message too big");
    if (observerOf(ws)) {
      const state = await this.load();
      if (!state) return this.gone(ws);
      const parsed = parseClientMessage(message);
      const session = await this.sessionStatus(state);
      if (parsed?.type === "refresh") return send(ws, { type: "view", view: observerViewFor(state, session) });
      return send(ws, { type: "refused", reason: parsed ? "not-allowed" : "bad-message", view: observerViewFor(state, session) });
    }
    const me = identityOf(ws);
    if (!me) return this.hello(ws, message);
    const state = await this.load();
    if (!state) return this.gone(ws);
    const parsed = parseClientMessage(message);
    if (!parsed || parsed.type === "hello") return send(ws, { type: "refused", reason: "bad-message", view: await this.view(state, me.player) });
    if (isCallMessage(parsed)) return this.callMessage(ws, parsed);
    if (parsed.type === "refresh") {
      await this.reportFinishedSessionHand(state);
      return send(ws, { type: "view", view: await this.view(state, me.player) });
    }
    if (state.benchmark) return send(ws, { type: "refused", reason: "not-allowed", view: await this.view(state, me.player) });
    if (parsed.type === "setBot" && parsed.ben && !(this.env.BEN_API_URL && attachmentOf(ws)?.account)) return send(ws, { type: "refused", reason: "not-allowed", view: await this.view(state, me.player) });
    const out = await this.dispatch({ type: "message", player: me.player, message: parsed, at: Date.now() });
    if (out.refused) send(ws, { type: "refused", reason: out.refused, view: await this.view(out.state, me.player) });
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.leaveCall(ws);
    await this.reconcile(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.leaveCall(ws);
    await this.reconcile(ws);
  }

  /**
   * Closes sockets past their hello deadline, reconciles connection counts, makes at most one bot
   * decision, and only once it is due (to stay within the per-invocation CPU limit), then a tick,
   * then re-arms.
   */
  async alarm(): Promise<void> {
    const now = Date.now();
    for (const ws of this.openSockets()) {
      const attachment = attachmentOf(ws);
      if (attachment && !establishedOf(ws) && now >= attachment.acceptedAt + HELLO_TIMEOUT_MS) ws.close(1008, "hello timeout");
    }
    const state = await this.load();
    await this.processPendingPlayerResults();
    // The game never waits for Cloudflare.
    if (now >= (this.relayRetryAt ?? 0)) this.ctx.waitUntil(this.cancelStrayRelays());
    if (state) {
      await this.reconcile();
      const current = await this.load();
      // During a replay of the finished hand, the bots to move are the replay's.
      const active = current ? activeTable(current) : undefined;
      const wake = active ? botWake(active) : undefined;
      const due = wake !== undefined && current?.benchmark ? Math.max(wake, (await this.ctx.storage.get<BenHold>(BEN_HOLD))?.until ?? 0) : wake;
      if (current?.benchmark && isFinished(current)) await this.reportFinishedSessionHand(current);
      if (current?.benchmark && current.benchmark.engineVersion !== BENCHMARK_ENGINE_VERSION) {
        await this.ctx.storage.deleteAlarm();
        return;
      }
      if (active && botToAct(active) !== undefined && due !== undefined && Date.now() >= due) {
        const action = await this.botAction(active);
        // While BEN was thinking the table may have gone, or moved on; a mere change of setting leaves the turn as it was.
        const latest = await this.load();
        if (action && latest && sameTurn(active, activeTable(latest))) await this.dispatch({ type: "bot", revision: activeTable(latest).revision, action, at: Date.now() });
      }
      if (await this.load()) await this.dispatch({ type: "tick", at: Date.now() });
    }
    // the only place the bot-pause floor applies: a wake still in the past here (a refused or
    // undecided bot action) must not fire the alarm again at once
    await this.arm(await this.load(), BOT_PAUSE_MS);
  }

  /**
   * What the bot to act does. BEN answers over the network, so the table can change meanwhile: the caller checks that it
   * is still the same turn. Undefined means the turn was dropped.
   */
  private async botAction(state: TableState): Promise<GameAction | undefined> {
    const owner = benToAct(state);
    if (owner !== undefined && state.benchmark) return this.benBenchmarkAction(state, state.benchmark.jobId);
    if (owner === undefined || !this.env.BEN_API_URL) return chooseBotAction(state);
    const dropped = new AbortController();
    this.benTurn = { state, dropped };
    const health = await this.ctx.storage.get<BenHealth>(BEN_HEALTH) ?? { failures: 0, restUntil: 0 }, before = { ...health };
    const ask = benRest(Date.now, health)(async ({ endpoint, params }, signal) => {
      const account = await new AuthStore(this.env.DB).accountIdOf(owner);
      if (!account || !await admitBen(this.env, account)) throw new Error("No BEN requests left");
      const answer = await askBen(this.env, endpoint, new URLSearchParams(params), signal);
      if (!answer) throw new Error("BEN failed");
      return answer;
    });
    try {
      return await chooseBotAction(state, { ask, signal: dropped.signal });
    } catch (error) {
      if (dropped.signal.aborted) return undefined;
      throw error;
    } finally {
      this.benTurn = undefined;
      if ((health.failures !== before.failures || health.restUntil !== before.restUntil) && await this.load()) await this.ctx.storage.put(BEN_HEALTH, health);
    }
  }

  /**
   * BEN's turn at a benchmark table. Its results are BEN's rating, so no other bot ever takes the turn: the table waits while
   * people play with BEN, tries again when BEN fails, and pauses the job if it goes on failing. Undefined means not now.
   */
  private async benBenchmarkAction(state: TableState, jobId: string): Promise<GameAction | undefined> {
    const failures = (await this.ctx.storage.get<BenHold>(BEN_HOLD))?.failures ?? 0;
    const hold = async (next: BenHold) => { if (await this.load()) await this.ctx.storage.put(BEN_HOLD, next); };
    try {
      if (!this.env.BEN_API_URL) throw new Error("BEN is not connected");
      if (await peoplePlayBen(this.env, Date.now())) {
        await hold({ until: Date.now() + BEN_RETRY_MS, failures });
        return undefined;
      }
      const ask: BenTransport = async ({ endpoint, params }, signal) => askBen(this.env, endpoint, new URLSearchParams(params), signal, BEN_BENCHMARK_WAIT_MS);
      const action = await chooseBotAction(state, { ask, only: true, timeoutMs: BEN_BENCHMARK_WAIT_MS + 1_000 });
      if (failures) await this.ctx.storage.delete(BEN_HOLD);
      return action;
    } catch (error) {
      if (failures + 1 < BEN_TRIES) {
        await hold({ until: Date.now() + BEN_RETRY_MS, failures: failures + 1 });
        return undefined;
      }
      console.error("benchmark paused: BEN isn't answering", jobId, error);
      try {
        await benchmarkOf(this.env).pause(jobId);
        // Asleep until the job is resumed. Only now, as the coordinator wakes a sleeping table of a job it still runs.
        await hold({ until: Infinity, failures: 0 });
      } catch (pauseError) {
        console.error("benchmark pause failed", jobId, pauseError);
        await hold({ until: Date.now() + BEN_RETRY_MS, failures });
      }
      return undefined;
    }
  }

  private openSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.READY_STATE_OPEN);
  }

  /** The first frame on a socket: version check, table check, then identify the player and connect. */
  private async hello(ws: WebSocket, message: string): Promise<void> {
    const version = helloVersion(message);
    if (version !== undefined && version !== PROTOCOL_VERSION) {
      send(ws, { type: "reload" });
      ws.close(1000, "reload");
      return;
    }
    const state = await this.load();
    if (!state) return this.gone(ws);
    const parsed = parseClientMessage(message);
    if (parsed?.type !== "hello") return send(ws, { type: "refused", reason: "bad-message", view: await this.view(state, undefined) });
    if (parsed.observer) {
      // Only generated boards can be watched: the play of an imported deal would reveal the uploaded cards.
      if (parsed.secret !== undefined || parsed.expectedPlayerId !== undefined || !state.listed || state.benchmark?.boardSource !== "generated") return this.gone(ws);
      if (!attachmentOf(ws)?.account) {
        send(ws, { type: "refused", reason: "not-allowed" });
        ws.close(1008, "sign in required");
        return;
      }
      if (this.openSockets().filter((other) => other !== ws && establishedOf(other)).length >= MAX_SOCKETS_PER_TABLE) {
        ws.close(1013, "too many connections");
        return;
      }
      ws.serializeAttachment({ ...attachmentOf(ws)!, role: "observer" } satisfies Attachment);
      return send(ws, { type: "view", view: observerViewFor(state, await this.sessionStatus(state)) });
    }
    const account = attachmentOf(ws)?.account;
    if ((account || parsed.expectedPlayerId !== undefined) && parsed.expectedPlayerId !== account?.primaryPlayerId) {
      send(ws, { type: "account-changed" });
      ws.close(1008, "account changed");
      return;
    }
    if (!account && parsed.secret === undefined) return send(ws, { type: "refused", reason: "bad-message", view: await this.view(state, undefined) });
    if (this.openSockets().filter((other) => other !== ws && establishedOf(other)).length >= MAX_SOCKETS_PER_TABLE) {
      ws.close(1013, "too many connections");
      return;
    }
    let player: PlayerId;
    let name = parsed.name;
    if (account) {
      const linked = new Set(await new AuthStore(this.env.DB).playerIdsForAccount(account.id));
      linked.add(account.primaryPlayerId);
      // Re-read live state after the D1 lookup; only this table decides which linked IDs are seated.
      const current = await this.load();
      if (!current) return this.gone(ws);
      const seated = Object.values(current.seats).flatMap((seat) => seat.kind === "human" && linked.has(seat.player) ? [seat.player] : []);
      if (seated.length > 1) {
        send(ws, { type: "identity-conflict" });
        ws.close(1008, "identity conflict");
        return;
      }
      player = seated[0] ?? account.primaryPlayerId;
      name = account.displayName;
    } else {
      player = await playerIdOf(parsed.secret!);
    }
    const calls = await callsOpenTo(this.env, account);
    ws.serializeAttachment({ ...attachmentOf(ws)!, player, name, ...(calls ? { calls } : {}) } satisfies Attachment);
    await this.dispatch({ type: "connect", player, name, at: Date.now() });
    // Tells the page that this table offers calls, and who is in one.
    if (calls && this.state) send(ws, { type: "callRoster", people: this.callRoster(this.state) });
  }

  private gone(ws: WebSocket): void {
    send(ws, { type: "gone" });
    ws.close(1000, "gone");
  }

  private async closeSocket(ws: WebSocket, code: number, reason: string): Promise<void> {
    ws.close(code, reason);
    this.leaveCall(ws);
    await this.reconcile(ws);
  }

  /**
   * Brings connection counts in line with the open sockets: a `disconnect` for each counted
   * connection that has no open socket. Covers closes, errors, and sockets lost in a restart.
   */
  private async reconcile(closing?: WebSocket): Promise<void> {
    const state = await this.load();
    if (!state) return;
    const open = new Map<PlayerId, number>();
    for (const ws of this.ctx.getWebSockets()) {
      const me = identityOf(ws);
      if (ws === closing || ws.readyState !== WebSocket.READY_STATE_OPEN || !me) continue;
      open.set(me.player, (open.get(me.player) ?? 0) + 1);
    }
    for (const [player, counted] of Object.entries(state.connections)) {
      for (let n = open.get(player) ?? 0; n < counted; n++) await this.dispatch({ type: "disconnect", player, at: Date.now() });
    }
    // After a restart nobody may be left in a call that was still being counted.
    await this.syncCall();
  }

  private async load(): Promise<TableState | null> {
    if (this.state === undefined) {
      this.state = (await this.ctx.storage.get<TableState>(STATE_KEY)) ?? null;
      // a fresh instance: sockets lost in a restart never reported their close
      if (this.state) await this.reconcile();
    }
    return this.state;
  }

  /** Stores the state, then sets the alarm for its next wake. */
  private async save(state: TableState, pending: readonly PlayerSessionOutcome[] = []): Promise<void> {
    this.state = state;
    await this.ctx.storage.transaction(async txn => {
      await txn.put(STATE_KEY, state);
      if (pending.length) await txn.put(`${PENDING_PLAYER_RESULT}${pending[0]!.sessionId}`, pending);
    });
    await this.arm(state);
  }

  /**
   * Sets the alarm for the earliest of: the state's next wake (a wake already past: `floorMs` from now);
   * RECONCILE_MS from now while connections are counted; and the earliest hello deadline of a pending
   * socket (the alarm closes overdue ones, so it cannot loop). Only `alarm()` passes a floor (one bot
   * pause, so a past wake it could not act on cannot busy-loop); any other event arms for the wake
   * itself, or now if it is past, so connection churn never moves a due or pending wake later.
   */
  private async arm(state: TableState | null, floorMs = 0): Promise<void> {
    const now = Date.now();
    const next = state ? nextWake(state) : undefined;
    const wake = next !== undefined && state?.benchmark ? Math.max(next, (await this.ctx.storage.get<BenHold>(BEN_HOLD))?.until ?? 0) : next;
    const backstop = state && Object.keys(state.connections).length > 0 ? now + RECONCILE_MS : Infinity;
    const hello = Math.min(...this.openSockets().flatMap((ws) => {
      const attachment = attachmentOf(ws);
      return attachment && !establishedOf(ws) ? [Math.max(attachment.acceptedAt + HELLO_TIMEOUT_MS, now)] : [];
    }));
    const report = state?.benchmark && isFinished(state) && await this.ctx.storage.get<number>(REPORTED_HAND) !== state.handNumber
      ? now + 10_000 : Infinity;
    const pendingRating = await this.ctx.storage.list({ prefix: PENDING_PLAYER_RESULT, limit: 1 });
    const playerRetry = pendingRating.size ? now + PLAYER_RESULT_RETRY_MS : Infinity;
    this.relayRetryAt = (await this.strayRelays()).size ? this.relayRetryAt ?? now + RELAY_RETRY_MS : undefined;
    const relayRetry = Math.max(this.relayRetryAt ?? Infinity, now);
    const at = Math.min(report, playerRetry, relayRetry, wake === undefined ? Infinity : (wake > now ? wake : now + floorMs), backstop, hello);
    if (at === Infinity) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  /** Applies an event; on a change stores it, then sends every identified connection its own view. */
  private async dispatch(event: TableEvent, retries = 3): Promise<Outcome> {
    const state = (await this.load())!;
    let beforeReduce = state;
    if (state.sessionId && event.type === "message" && event.message.type === "deal") {
      const board = await this.env.SESSIONS.get(this.env.SESSIONS.idFromName(state.sessionId)).boardFor(state.id, state.handNumber);
      if (!board) return { state, refused: "not-ready" };
      beforeReduce = { ...state, sessionBoard: { ...board, index: state.handNumber } };
    } else if (event.type === "message" && event.message.type === "deal" && retries > 0 && isReplayHand(state) && dealsNow(state, event.player)) {
      const replay = await this.pickReplay(state);
      // The archive read let other messages in; this event was judged against a state that is gone, so judge it again.
      // Identity, not revision: connect and disconnect change the state without bumping it, and every change goes through save.
      const fresh = await this.load();
      if (!fresh) return { state, expired: true };
      // Bounded: a busy table cannot starve the deal; after the last retry it is dealt fresh, without a replay.
      if (fresh !== state) return this.dispatch(event, retries - 1);
      if (replay) beforeReduce = { ...state, replayBoard: { ...replay, index: state.handNumber } };
    }
    const out = reduce(beforeReduce, event, secureRandom);
    if (out.expired) {
      await this.expire(state);
      return out;
    }
    if (out.state === state) return out;
    // A refusal hands back the state it was given, replay board included; nothing changed, so nothing is stored.
    if (out.state === beforeReduce) return { ...out, state };
    const completedRubber = event.type === "message" && event.message.type === "deal" && out.state.handNumber > state.handNumber
      ? this.completedRubberOutcomes(state) : [];
    await this.save(out.state, completedRubber);
    if (this.benTurn && !sameTurn(this.benTurn.state, activeTable(out.state))) this.benTurn.dropped.abort();
    if (completedRubber.length) await this.processPendingPlayerResults();
    await this.reportFinishedSessionHand(out.state);
    await this.broadcast(out.state);
    const summary = summaryOf(out.state);
    if (JSON.stringify(summary) !== JSON.stringify(summaryOf(state)) || out.state.host !== state.host) {
      // the change is already stored and sent; a missed lobby update is repaired by the next change to the lobby row
      try {
        await this.lobby().update(summary, out.state.host);
      } catch {
        console.warn("table: lobby update failed; a later seat or score change will repair it");
      }
    }
    // after the broadcast, so archive latency never delays the result
    if (!isFinished(state) && isFinished(out.state)) await this.archiveFinishedHand(out.state);
    return out;
  }

  private async broadcast(state: TableState): Promise<void> {
    await this.sendViews(state);
    // Seats and names may have changed. The game never waits on, or fails with, the call.
    await this.syncCall();
  }

  private async sendViews(state: TableState): Promise<void> {
    const sockets = this.ctx.getWebSockets();
    if (!sockets.length) return;
    const sessionStatus = await this.sessionStatus(state);
    for (const ws of sockets) {
      const me = identityOf(ws);
      if (me) send(ws, { type: "view", view: viewFor(state, me.player, sessionStatus) });
      else if (observerOf(ws)) send(ws, { type: "view", view: observerViewFor(state, sessionStatus) });
    }
  }

  private async sessionStatus(state: TableState) {
    if (!state.sessionId) return undefined;
    try { return await this.env.SESSIONS.get(this.env.SESSIONS.idFromName(state.sessionId)).status(state.id); }
    catch { return undefined; }
  }

  /** A replay for the next hand, or undefined when none is eligible or the archive fails; a hand is never blocked on the archive. */
  private async pickReplay(state: TableState) {
    try { return await new DealArchive(this.env.DB).pickReplay(Date.now(), "online", replayVulnerability(state)); }
    catch (error) { console.warn("table: deal archive unavailable; dealing a fresh hand", error); return undefined; }
  }

  /** Stores a just-finished hand's result; duplicate session tables never write to the archive. */
  private async archiveFinishedHand(state: TableState): Promise<void> {
    const game = state.game;
    if (state.sessionId || !game) return;
    try {
      await new DealArchive(this.env.DB).record({
        deal: game.initialDeal, dealer: game.dealer, vulnerability: game.vulnerability, actions: game.history.actions,
        source: "online", playedAt: Date.now(), ...(state.replay ? { replayOf: state.replay.dealId } : {})
      });
    } catch (error) { console.warn("table: deal archive write failed; the hand is unaffected", error); }
  }

  private async reportFinishedSessionHand(state: TableState): Promise<void> {
    if (!state.sessionId || !state.handNumber || !state.game || (state.game.phase !== "complete" && state.game.phase !== "passed-out")) return;
    const nsScore = state.game.phase === "complete" ? state.game.score?.score ?? 0 : 0;
    if (state.benchmark) {
      if (await this.ctx.storage.get<number>(REPORTED_HAND) === state.handNumber) return;
      // A durable retry alarm was armed with the finished state. Persist the replay before the session can advance.
      await new BenchmarkStore(this.env.DB).recordResult({ jobId: state.benchmark.jobId, tableIndex: state.benchmark.tableIndex,
        boardIndex: state.handNumber - 1, actions: state.game.history.actions.slice(0, state.game.history.cursor),
        contract: state.game.contract ?? null, tricks: state.game.score?.tricksTaken ?? null, nsScore, completedAt: state.turnSince });
      const reported = await this.env.SESSIONS.get(this.env.SESSIONS.idFromName(state.sessionId)).report(state.id, state.handNumber - 1, nsScore);
      if (!reported) throw new Error("Benchmark session rejected finished hand");
      await this.ctx.storage.put(REPORTED_HAND, state.handNumber);
      return;
    }
    try { await this.env.SESSIONS.get(this.env.SESSIONS.idFromName(state.sessionId)).report(state.id, state.handNumber - 1, nsScore); }
    catch { console.warn("table: session result report failed; a later refresh will retry"); }
  }

  private async view(state: TableState, player: PlayerId | undefined) {
    return viewFor(state, player, await this.sessionStatus(state));
  }

  /** Removes a table at an admin's request, including its lobby entry, alarm, storage, and sockets. */
  private async deleteAdmin(): Promise<boolean> {
    const state = await this.load();
    if (!state) return false;
    await this.expire(state, true);
    return true;
  }

  /** Removes the lobby entry first, so a failed removal leaves the table for the alarm's retry instead of a stale lobby row. */
  private async expire(state: TableState, closeSockets = false): Promise<void> {
    await this.endCalls("left-seat");
    const pending = this.completedRubberOutcomes(state);
    await this.lobby().remove(state.id);
    await this.erase(closeSockets, pending);
  }

  /** A rubber is finalized only when the next deal actually starts or its table is removed. */
  private completedRubberOutcomes(state: TableState): PlayerSessionOutcome[] {
    if (state.scoring !== "rubber" || !state.rubberTracking || !state.rubberParticipants || !state.rubber) return [];
    const summary = summarizeRubber(state.rubber);
    if (!summary.wonOn || state.rubber.hands.some(hand => hand.invalidated)) return [];
    const sessionId = `${state.id}:rubber:${summary.wonOn}`;
    return state.rubberParticipants.map(({ player, side }) => ({
      ...sessionWeights(state.rubberWeights?.find(w => w.player === player)),
      playerId: player, sessionId, format: "rubber", side, outcome: !summary.winner ? 0.5 : side === summary.winner ? 1 : 0, completedAt: state.turnSince
    }));
  }

  /** Retry each rubber independently; a successful write acknowledges only its own durable key. */
  private async processPendingPlayerResults(): Promise<void> {
    const pending = await this.ctx.storage.list<readonly PlayerSessionOutcome[]>({ prefix: PENDING_PLAYER_RESULT, limit: 10 });
    for (const [key, outcomes] of pending) {
      const status = await this.persistPlayerResult(outcomes);
      if (status === "recorded" || status === "existing" || status === "conflict" || status === "unlinked") await this.ctx.storage.delete(key);
    }
  }

  /** Resolve authenticated seats before writing; unresolved identities are ignored, and D1 failures retry durably. */
  private async persistPlayerResult(outcomes: readonly PlayerSessionOutcome[]): Promise<"recorded" | "existing" | "conflict" | "unlinked" | "busy"> {
    try {
      const playerIds = [...new Set(outcomes.map(row => row.playerId))];
      if (!playerIds.length) return "unlinked";
      const linked = await this.env.DB.prepare(`SELECT i.player_id AS playerId, a.primary_player_id AS accountPlayerId
        FROM account_player_identities i JOIN accounts a ON a.id = i.account_id
        WHERE i.player_id IN (${playerIds.map(() => "?").join(",")})`).bind(...playerIds).all<{ playerId: string; accountPlayerId: string }>();
      const accountIdentity = new Map(linked.results.map(row => [row.playerId, row.accountPlayerId]));
      const canonical = new Map<string, PlayerSessionOutcome>();
      for (const row of outcomes) {
        const accountPlayerId = accountIdentity.get(row.playerId);
        if (!accountPlayerId) continue;
        canonical.set(`${accountPlayerId}\u0000${row.side}`, { ...row, playerId: accountPlayerId });
      }
      const authenticated = [...canonical.values()];
      if (!authenticated.some(row => row.side === "NS") || !authenticated.some(row => row.side === "EW")) return "unlinked";
      const status = await new PlayerRatingStore(this.env.DB).recordResult(authenticated);
      if (status === "conflict") console.error("player rating session conflict", outcomes[0]?.sessionId);
      return status;
    } catch (error) {
      console.warn("table: player rating write failed; durable retry scheduled", outcomes[0]?.sessionId, error);
      return "busy";
    }
  }

  private async erase(closeSockets = true, pending: readonly PlayerSessionOutcome[] = []): Promise<void> {
    await this.ctx.storage.transaction(async txn => {
      if (pending.length) await txn.put(`${PENDING_PLAYER_RESULT}${pending[0]!.sessionId}`, pending);
      const keys = await txn.list();
      await txn.delete([...keys.keys()].filter(key => !key.startsWith(PENDING_PLAYER_RESULT) && !key.startsWith(RELAY_PASSWORD)));
    });
    this.state = null;
    if (closeSockets) {
      for (const ws of this.openSockets()) this.gone(ws);
    }
    await this.arm(null);
  }

  private callMembers() {
    return this.openSockets().flatMap((ws) => {
      const attachment = attachmentOf(ws);
      return attachment?.call && attachment.player ? [{ ws, player: attachment.player, account: attachment.account?.id, place: attachment.call }] : [];
    });
  }

  private callRoster(state: TableState) {
    return rosterOf(state, this.callMembers());
  }

  private setCall(ws: WebSocket, place: CallPlace | undefined): void {
    const attachment = { ...attachmentOf(ws)! };
    if (place) attachment.call = place; else delete attachment.call;
    ws.serializeAttachment(attachment);
  }

  /** Frees a socket's place and cancels its relay passwords; callers then `syncCall`. */
  private leaveCall(ws: WebSocket, reason?: CallEndReason): string[] {
    const place = attachmentOf(ws)?.call;
    if (!place) return [];
    this.setCall(ws, undefined);
    if (reason) send(ws, { type: "callEnded", reason });
    this.ctx.waitUntil(this.cancelRelay(place.id).then(async () => {
      if ((await this.strayRelays()).size) await this.arm(this.state ?? null);
    }));
    return [place.id];
  }

  /** Ids that still have relay passwords although nobody in the call has that id. */
  private async strayRelays(): Promise<Set<string>> {
    const issued = await this.ctx.storage.list({ prefix: RELAY_PASSWORD });
    if (!issued.size) return new Set();
    const members = new Set(this.callMembers().map(({ place }) => place.id));
    return new Set([...issued.keys()].map((key) => key.split(":")[1]!).filter((id) => !members.has(id)));
  }

  private async cancelStrayRelays(): Promise<void> {
    // Set before anything is awaited, so alarms meanwhile do not start another round.
    this.relayRetryAt = Date.now() + RELAY_RETRY_MS;
    const stray = await this.strayRelays();
    if (!stray.size) return;
    await Promise.all([...stray].map((id) => this.cancelRelay(id)));
    await this.arm(this.state ?? null, BOT_PAUSE_MS);
  }

  /** Cancels relay passwords issued to one member. One that cannot be cancelled stays listed for the next try, until it expires. */
  private async cancelRelay(id: string, except?: string): Promise<void> {
    const issued = await this.ctx.storage.list<number>({ prefix: `${RELAY_PASSWORD}${id}:` });
    await Promise.all([...issued].map(async ([key, expires]) => {
      const username = key.slice(`${RELAY_PASSWORD}${id}:`.length);
      if (username === except) return;
      if (expires <= Date.now() || await revokeRelay(this.env, username)) await this.ctx.storage.delete(key);
    }));
  }

  /**
   * Brings the call in line with the seats: someone without a seat leaves it, everyone who may join gets the new
   * roster, and the traffic count learns how many people are in it. Never touches the table's state or revision.
   */
  private async syncCall(left: string[] = []): Promise<void> {
    const state = this.state;
    if (!state) return;
    for (const { ws, player } of this.callMembers()) if (!callSeat(state, player)) left = [...left, ...this.leaveCall(ws, "left-seat")];
    const people = this.callRoster(state);
    const roster = JSON.stringify(people);
    if (left.length || roster !== (this.sentRoster ?? "[]")) {
      for (const ws of this.openSockets()) {
        const attachment = attachmentOf(ws);
        if (!attachment?.calls || attachment.player === undefined) continue;
        const you = attachment.call && !attachment.call.pending ? attachment.call.id : undefined;
        send(ws, { type: "callRoster", ...(you ? { you } : {}), people, ...(left.length ? { left } : {}) });
      }
    }
    this.sentRoster = roster;
    if ((await this.ctx.storage.get<number>(CALL_PEOPLE) ?? 0) === people.length) return;
    try {
      await new CallUsageStore(this.env.DB).settle(state.id, people.length, Date.now());
      await this.ctx.storage.put(CALL_PEOPLE, people.length);
    } catch { console.warn("table: call traffic could not be counted; the next change tries again"); }
  }

  /** Ends this table's call for everyone. Cancelling the passwords also stops a page that ignores the message. */
  async endCalls(reason: CallEndReason): Promise<void> {
    if (!await this.load()) return;
    for (const { ws } of this.callMembers()) this.leaveCall(ws, reason);
    await this.syncCall();
  }

  private async callMessage(ws: WebSocket, message: CallClientMessage): Promise<void> {
    if (message.type === "callJoin") return this.joinCall(ws, message);
    if (message.type === "callLeave") return this.syncCall(this.leaveCall(ws));
    const place = attachmentOf(ws)?.call;
    if (!place || place.pending) return;
    if (message.type === "callState") {
      if (place.mic === message.mic) return;
      this.setCall(ws, { ...place, mic: message.mic });
      return this.syncCall();
    }
    if (message.type === "callSignal") {
      if (!this.signals.allow(ws, Date.now())) return;
      const to = this.callMembers().find((member) => member.place.id === message.to && !member.place.pending);
      if (to && to.ws !== ws) send(to.ws, { type: "callSignal", from: place.id, data: message.data });
      return;
    }
    // callRefresh: the old password is left to expire, as the connection still uses it until it has moved to the new one.
    if (Date.now() - place.relayAt < RENEW_AFTER_MS) return;
    this.setCall(ws, { ...place, relayAt: Date.now() });
    const refused = await this.relayFor(ws, place.id);
    if (refused === "limit" || refused === "paused" || refused === "not-allowed") return this.syncCall(this.leaveCall(ws, refused));
    // Not now: let the page ask again before its password expires.
    const current = attachmentOf(ws)?.call;
    if (refused && current?.id === place.id) this.setCall(ws, { ...current, relayAt: place.relayAt });
  }

  private async joinCall(ws: WebSocket, message: Extract<CallClientMessage, { type: "callJoin" }>): Promise<void> {
    const account = attachmentOf(ws)?.account;
    const id = account && await publicCallId(account.id, message.callId);
    // Read after the wait above: from here to the reservation nothing else can run.
    const attachment = attachmentOf(ws);
    const state = this.state;
    if (!id || !attachment?.calls || attachment.player === undefined || !state || !callSeat(state, attachment.player)) {
      return send(ws, { type: "callRefused", reason: "not-allowed" });
    }
    if (attachment.call?.pending) return;
    // One device per player, matched by the verified account. The same page coming back just takes its place again.
    // A player holds one seat, so this also keeps the call to four people.
    for (const other of this.callMembers()) {
      if (other.ws !== ws && other.account === attachment.account!.id) this.leaveCall(other.ws, other.place.id === id ? undefined : "other-device");
    }
    const join = ++this.joins;
    this.setCall(ws, { id, mic: message.mic, relayAt: Date.now(), pending: join });
    const refused = await this.relayFor(ws, id, join);
    if (attachmentOf(ws)?.call?.pending !== join) return this.syncCall();
    if (refused) {
      this.leaveCall(ws);
      send(ws, { type: "callRefused", reason: refused });
    } else this.setCall(ws, { id, mic: message.mic, relayAt: Date.now() });
    await this.syncCall();
  }

  /** Sends a member a new relay password, or says why not. `join`: the join it is for; none for someone already in the call. */
  private async relayFor(ws: WebSocket, id: string, join?: number): Promise<CallRefusal | undefined> {
    const inCall = join === undefined;
    const now = Date.now();
    const account = attachmentOf(ws)?.account?.id;
    try {
      if (!account || !await mayCall(this.env, account)) return "not-allowed";
      const stop = await callStop(this.env, now, inCall);
      if (stop) return stop;
      const key = await hash(`call:${account}`);
      if (!inCall && !await new AuthStore(this.env.DB).admitAuthAttempt(key, now, HOUR_MS, CALL_JOINS_PER_HOUR)) return "too-many";
    } catch { return "unavailable"; }
    const relay = await issueRelay(this.env);
    if (!relay) return "unavailable";
    const issued = `${RELAY_PASSWORD}${id}:${relay.username}`;
    await this.ctx.storage.put(issued, now + RELAY_TTL_MS);
    // The player may have left, closed the page or lost the seat while Cloudflare answered.
    const place = attachmentOf(ws)?.call;
    if (ws.readyState !== WebSocket.READY_STATE_OPEN || place?.id !== id || place.pending !== join) {
      // Only this one: the same page may already be back on another socket with a password of its own.
      if (await revokeRelay(this.env, relay.username)) await this.ctx.storage.delete(issued);
      return "unavailable";
    }
    if (!inCall) this.ctx.waitUntil(this.cancelRelay(id, relay.username));
    send(ws, { type: "callIce", iceServers: relay.iceServers, renewMs: RELAY_RENEW_MS });
    return undefined;
  }

  private lobby() {
    return lobbyOf(this.env);
  }
}
