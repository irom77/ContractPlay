import { emptyRubber, isRubberLimit, SEATS, summarizeRubber } from "@contractplay/core";
import type { ClientMessage } from "@contractplay/protocol";
import { accept, refuse, scoringOf, withoutKeys, type Outcome, type PlayerId, type TableState } from "./state.js";

type LimitMessage = Extract<ClientMessage, { type: "setRubberLimit" | "answerRubberLimit" }>;

const humans = (state: TableState) => SEATS.flatMap(seat => {
  const occupant = state.seats[seat];
  return occupant.kind === "human" ? [occupant.player] : [];
});

function allowed(state: TableState, limit: number | null) {
  return limit === null || (isRubberLimit(limit) && limit > (state.rubber?.hands.filter(hand => !hand.invalidated).length ?? 0));
}

// Preserve any private carding discussion when the host changes a setting.
function applyLimit(state: TableState, maxHands: number | null): Outcome {
  const rubber = { ...(state.rubber ?? emptyRubber()) };
  if (maxHands === null) delete rubber.maxHands;
  else rubber.maxHands = maxHands;
  return accept(state, { rubber, limitVote: undefined, agreement: state.agreement });
}

export function changeLimit(state: TableState, player: PlayerId, message: LimitMessage): Outcome {
  if (scoringOf(state) !== "rubber" || state.sessionId || state.benchmark) return refuse(state, "not-allowed");
  const vote = state.limitVote;
  if (message.type === "answerRubberLimit") {
    if (!vote || vote.id !== message.id || !vote.participants.includes(player)) return refuse(state, "stale");
    if (!message.approve) return accept(state, { limitVote: undefined, agreement: state.agreement });
    if (vote.approved.includes(player)) return { state };
    const approved = [...vote.approved, player];
    if (approved.length === vote.participants.length) return applyLimit(state, vote.maxHands);
    return accept(state, { limitVote: { ...vote, approved }, agreement: state.agreement });
  }

  const participants = humans(state);
  if (player !== state.host || !participants.includes(player) || vote) return refuse(state, "not-allowed");
  if (message.revision !== state.revision || message.handNumber !== state.handNumber) return refuse(state, "stale");
  const { maxHands } = message;
  if (maxHands !== null && !isRubberLimit(maxHands)) return refuse(state, "not-allowed");
  if (state.rubber && summarizeRubber(state.rubber).wonOn) {
    // The old scorecard remains authoritative until the next deal, including for ratings.
    return accept(state, { nextMaxHands: maxHands, agreement: state.agreement });
  }
  if (!allowed(state, maxHands)) return refuse(state, "not-allowed");
  if ((state.rubber?.maxHands ?? null) === maxHands) return { state };
  if (!state.rubber?.lastDealer || participants.length === 1) return applyLimit(state, maxHands);
  return accept(state, { agreement: state.agreement,
    limitVote: { id: state.revision + 1, maxHands, participants, approved: [player] } });
}

/** Ordinary play continues during voting. A changed electorate or a crossed deadline voids the proposal. */
export function checkLimitVote(result: Outcome): Outcome {
  const { state } = result;
  const vote = state.limitVote;
  if (vote) {
    const players = humans(state);
    if (players.length !== vote.participants.length || players.some((id) => !vote.participants.includes(id))
      || !allowed(state, vote.maxHands) || !state.rubber || summarizeRubber(state.rubber).wonOn) {
      return { ...result, state: withoutKeys(state, "limitVote") };
    }
  }
  // Invalidating the final hand reopens the previous rubber.
  if (state.nextMaxHands !== undefined && state.rubber && !summarizeRubber(state.rubber).wonOn) {
    return { ...result, state: withoutKeys(state, "nextMaxHands") };
  }
  return result;
}
