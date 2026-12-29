import { legalCards, validatePlay, type BotConfig, type BotPlayer } from "@contractplay/core";
import { isLegalCall } from "../auction.js";
import { benBidRequest, benPlayRequest, parseBenBid, parseBenCard, type BenRequest } from "./encoding.js";

/** Sends one request to BEN and resolves to its JSON answer; the host supplies it.
 * `signal` aborts once the bot stops waiting: with a `TimeoutError` if BEN took too long, or with the turn's own reason if the turn was dropped. */
export type BenTransport = (request: BenRequest, signal: AbortSignal) => Promise<unknown>;
/** The longest a bot waits for BEN before the fallback takes the turn. */
export const BEN_TIMEOUT_MS = 8000;

/**
 * A bot whose calls and cards come from BEN. `fallback` takes any turn BEN doesn't answer in time, or answers with
 * something that isn't a legal call or card. Of `config`, BEN itself follows only the bidding style.
 * Aborting `signal` drops the turn: the bot rejects with the signal's reason, and the fallback isn't asked.
 */
export function createBenBot(config: BotConfig, transport: BenTransport, fallback: Pick<BotPlayer, "chooseBid" | "chooseCard">,
  { timeoutMs = BEN_TIMEOUT_MS, signal }: Readonly<{ timeoutMs?: number; signal?: AbortSignal }> = {}): BotPlayer {
  /** BEN's answer to one request, or undefined if it failed or took too long. */
  async function ask(request: BenRequest): Promise<Readonly<Record<string, unknown>> | undefined> {
    if (signal?.aborted) throw signal.reason;
    const waiting = new AbortController();
    let stop: (reason: unknown) => void = () => {};
    const stopped = new Promise<undefined>((resolve) => { stop = (reason) => { waiting.abort(reason); resolve(undefined); }; });
    const timer = setTimeout(() => stop(new DOMException("BEN took too long", "TimeoutError")), timeoutMs);
    const drop = () => stop(signal?.reason);
    signal?.addEventListener("abort", drop);
    let reply: unknown;
    try {
      reply = await Promise.race([transport(request, waiting.signal), stopped]);
    } catch {
      reply = undefined;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", drop);
    }
    if (signal?.aborted) throw signal.reason;
    return reply && typeof reply === "object" ? reply as Record<string, unknown> : undefined;
  }
  return {
    config,
    async chooseBid(hand, auction, seat, vulnerability) {
      const bid = parseBenBid((await ask(benBidRequest(hand, auction, seat, config.biddingStyle, vulnerability)))?.bid);
      return bid && isLegalCall(bid, auction, seat) ? bid : fallback.chooseBid(hand, auction, seat, vulnerability);
    },
    async chooseCard(context) {
      const legal = legalCards(context.hand, context.ledSuit);
      if (legal.length === 1) return legal[0]!;
      const card = parseBenCard((await ask(benPlayRequest(context, config.biddingStyle)))?.card);
      return card && validatePlay(context.hand, card, context.ledSuit).legal ? card : fallback.chooseCard(context);
    }
  };
}
