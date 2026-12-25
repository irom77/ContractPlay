import type { Seat } from "@contractplay/core";

/** Largest `callSignal` frame, allowed only on sockets already in the call; everything else keeps MAX_MESSAGE_BYTES. */
export const MAX_SIGNAL_BYTES = 16_384;

/**
 * What two members of a call tell each other to connect. `link` names one browser connection: its offering side picks it,
 * so a message meant for a connection that has since been replaced is recognised and ignored. `round` numbers the offers,
 * and an answer repeats it, so the answer to an earlier offer is not taken for the answer to the latest.
 */
export type CallSignal =
  | { link: string; description: { type: "offer" | "answer"; sdp: string; round: number } }
  | { link: string; candidate: { candidate: string; sdpMid?: string; sdpMLineIndex?: number; usernameFragment?: string } }
  /** Asks the offering side to connect again; without `link` the sender has no connection to repair. */
  | { link?: string; restart: true };

export type CallPerson = { id: string; seat: Seat; name: string; mic: boolean };
export type CallEndReason = "other-device" | "left-seat" | "paused" | "limit" | "not-allowed";
export type CallRefusal = "not-allowed" | "too-many" | "paused" | "limit" | "unavailable";
export type IceServer = { urls: string | string[]; username?: string; credential?: string };

export type CallClientMessage =
  /** `callId` is this page's secret. Others see only an id the server derives from it, so nobody can take a member's place. */
  | { type: "callJoin"; callId: string; mic: boolean }
  | { type: "callState"; mic: boolean }
  | { type: "callSignal"; to: string; data: CallSignal }
  | { type: "callRefresh" } | { type: "callLeave" };

export type CallServerMessage =
  /** Sent to everyone who may join, in the call or not. `you` is the receiver's own id once in it; `left` hung up on purpose, so need no wait for a return. */
  | { type: "callRoster"; you?: string; people: CallPerson[]; left?: string[] }
  | { type: "callSignal"; from: string; data: CallSignal }
  /** Relay passwords; ask for the next ones with `callRefresh` after `renewMs`. */
  | { type: "callIce"; iceServers: IceServer[]; renewMs: number }
  | { type: "callRefused"; reason: CallRefusal }
  | { type: "callEnded"; reason: CallEndReason };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const LINK = /^[a-z0-9]{8}$/;
const PERSON = /^[a-f0-9]{16}$/;

/** A relay candidate may name the sender's own address as `raddr`; blank it. Direct candidates are dropped (undefined). */
function relayOnly(candidate: string): string | undefined {
  if (/[\r\n]/.test(candidate) || !/ typ relay(?= |$)/.test(candidate)) return undefined;
  return candidate.replace(/ raddr \S+/, " raddr 0.0.0.0").replace(/ rport \d+/, " rport 9");
}

function relayOnlySdp(sdp: string): string {
  return sdp.split(/\r\n|\r|\n/).flatMap((line) => {
    if (!line.startsWith("a=candidate:")) return [line];
    const kept = relayOnly(line);
    return kept ? [kept] : [];
  }).join("\r\n");
}

/** Checks a signal and removes anything that would show one player's internet address to another. */
export function parseCallSignal(v: unknown): CallSignal | undefined {
  if (!isRecord(v)) return undefined;
  const link = typeof v.link === "string" && LINK.test(v.link) ? v.link : undefined;
  if (v.link !== undefined && !link) return undefined;
  if (v.restart !== undefined) return v.restart === true ? { ...(link ? { link } : {}), restart: true } : undefined;
  if (!link) return undefined;
  if (isRecord(v.description)) {
    const { type, sdp, round } = v.description;
    if ((type !== "offer" && type !== "answer") || typeof sdp !== "string" || !Number.isSafeInteger(round) || (round as number) < 1) return undefined;
    return { link, description: { type, sdp: relayOnlySdp(sdp), round: round as number } };
  }
  if (isRecord(v.candidate)) {
    const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = v.candidate;
    const kept = typeof candidate === "string" ? relayOnly(candidate) : undefined;
    if (!kept) return undefined;
    return { link, candidate: { candidate: kept,
      ...(typeof sdpMid === "string" ? { sdpMid } : {}),
      ...(Number.isSafeInteger(sdpMLineIndex) && (sdpMLineIndex as number) >= 0 ? { sdpMLineIndex: sdpMLineIndex as number } : {}),
      ...(typeof usernameFragment === "string" ? { usernameFragment } : {}) } };
  }
  return undefined;
}

export function parseCallMessage(data: Record<string, unknown>): CallClientMessage | undefined {
  switch (data.type) {
    case "callJoin": return typeof data.callId === "string" && /^[a-f0-9]{32}$/.test(data.callId) && typeof data.mic === "boolean"
      ? { type: "callJoin", callId: data.callId, mic: data.mic } : undefined;
    case "callState": return typeof data.mic === "boolean" ? { type: "callState", mic: data.mic } : undefined;
    case "callSignal": {
      const signal = parseCallSignal(data.data);
      return signal && typeof data.to === "string" && PERSON.test(data.to) ? { type: "callSignal", to: data.to, data: signal } : undefined;
    }
    case "callRefresh": case "callLeave": return { type: data.type };
    default: return undefined;
  }
}
