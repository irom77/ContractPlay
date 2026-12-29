import { changeLimit, checkLimitVote } from "./rubber-limit.js";
import { answerSwap, checkSwapProposal, proposeSwap } from "./partner-swap.js";
import { cardId, explainableDefenders, SEATS, cleanName } from "@contractplay/core";
import { BEN_AGREEMENTS, BOT_AGREEMENTS } from "@contractplay/protocol";
import { accept, refuse, seatOf, type Outcome, type TableEvent, type TableState } from "./state.js";
import { answerClaim, claim, withdrawClaim } from "./claim.js";
import { act, applyBotEvent, cancelHand, dealHand, deciderOf, invalidateHand, takeBack } from "./hand.js";
import { autoPlay, connect, disconnect, handToBot, resume, setHints, tick } from "./presence.js";
import { checkPlayAgain, forReplay, startPlayAgain, stopPlayAgain, withReplay } from "./play-again.js";
import { clearSeat, leave, rename, setBot, sit } from "./seats.js";

/**
 * Applies one event.
 * `random` shuffles the deck: production callers must supply a cryptographically secure source.
 */
export function reduce(state: TableState, event: TableEvent, random: () => number): Outcome {
  const again = state.playAgain;
  // The hand is over while it is played again, so every bot action is the replay's.
  if (again && (event.type === "bot" || (event.type === "message" && forReplay(state, event.player, event.message)))) {
    const played = applyEvent(again.table, event, random);
    return { ...played, state: played.state === again.table ? state : withReplay(state, played.state) };
  }
  const result = applyEvent(state, event, random);
  if (result.state === state) return result;
  return checkLimitVote({ ...result, state: checkSwapProposal(checkPlayAgain(state, result.state)) });
}

function applyEvent(state: TableState, event: TableEvent, random: () => number): Outcome {
  switch (event.type) {
    case "bot": return applyBotEvent(state, event.revision, event.action, event.at);
    case "connect": return connect(state, event.player, event.name, event.at);
    case "disconnect": return disconnect(state, event.player, event.at);
    case "tick": return tick(state, event.at);
    case "message": break;
  }
  const { player, message, at } = event;
  switch (message.type) {
    case "sit": return sit(state, player, state.names[player] ?? "Player", message.seat, at);
    case "leave": return leave(state, player);
    case "setBot": return setBot(state, player, message.seat, message.skill, message.character, message.custom, message.ben);
    case "clearSeat": return clearSeat(state, player, message.seat);
    case "rename": return rename(state, player, message.name);
    case "deal": return dealHand(state, player, at, random);
    case "refresh": return { state };
    case "playAgain": return startPlayAgain(state, player, at);
    case "stopPlayAgain": return stopPlayAgain(state, player);
    case "act": return act(state, player, message, at);
    case "handToBot": return handToBot(state, player, message.seat, at);
    case "resume": return resume(state, player);
    case "autoPlay": return autoPlay(state, player);
    case "setHints": return setHints(state, player, message.enabled);
    case "takeBack": return takeBack(state, player, at);
    case "cancelHand": return cancelHand(state, player, at);
    case "setRubberLimit":
    case "answerRubberLimit": return changeLimit(state, player, message);
    case "invalidateHand": return invalidateHand(state, player);
    case "proposeSeatSwap": return proposeSwap(state, player);
    case "answerSeatSwap": return answerSwap(state, player, message.id, message.approve);
    case "askAgreement":
    case "answerAgreement": {
      const seat = seatOf(state, player);
      const info = seat && state.seats[seat];
      const game = state.game;
      if (!seat || info?.kind !== "human" || info.standIn || !game || state.pendingClaim ||
          message.revision !== state.revision) return refuse(state, "not-allowed");
      const request = state.agreement;
      if (message.type === "answerAgreement") {
        const answer = cleanName(message.answer, 300);
        if (!answer || !request || request.answer || seat !== request.responder) return refuse(state, "not-allowed");
        return accept(state, { agreement: { ...request, answer } });
      }
      const { defender, card } = message;
      if (card && ![...game.currentTrick, ...(game.completedTricks.at(-1) ?? [])].some(
        play => play.seat === defender && cardId(play.card) === cardId(card)
      )) return refuse(state, "not-allowed");
      const repeated = request?.defender === defender && (!card || (request.card && cardId(request.card) === cardId(card)));
      if (!explainableDefenders(game).includes(defender) || deciderOf(state, game.currentActor) !== seat ||
          (request && !request.answer) || repeated) return refuse(state, "not-allowed");
      const responder = SEATS[(SEATS.indexOf(defender) + 2) % 4]!;
      const partner = state.seats[responder], asked = state.seats[defender];
      const automated = partner.kind === "bot" || (partner.kind === "human" && partner.standIn);
      return accept(state, { agreement: { asker: seat, defender, responder, ...(card && { card }), ...(automated ? { answer: asked.kind === "bot" && asked.ben ? BEN_AGREEMENTS : BOT_AGREEMENTS } : {}) } });
    }
    case "claim": return claim(state, player, message.tricks, at);
    case "answerClaim": return answerClaim(state, player, message.accept, message.claimId, at);
    case "withdrawClaim": return withdrawClaim(state, player, at);
  }
}
