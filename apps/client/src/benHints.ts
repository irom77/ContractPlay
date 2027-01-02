import { createBenBot, type BidHint, type PlayHint } from "@contractplay/bots";
import { legalCards, type BiddingStyle, type BotPlayer } from "@contractplay/core";
import { askBen } from "./benBots.js";

const unavailable = () => { throw new Error("No legal BEN recommendation"); };

export function hintSource(useBen: boolean, biddingStyle: BiddingStyle, signal: AbortSignal) {
  const bot = useBen && createBenBot({ skill: "expert", biddingStyle }, askBen,
    { chooseBid: unavailable, chooseCard: unavailable }, { signal });

  async function suggest<T extends BidHint | PlayHint>(choose: (player: BotPlayer) => Promise<T>, expert: () => Promise<T>): Promise<T> {
    if (!bot) return expert();
    try {
      return await choose(bot);
    } catch (error) {
      if (signal.aborted) throw error;
      const hint = await expert();
      return { ...hint, reason: "Expert (BEN unavailable). " + hint.reason };
    }
  }

  return {
    bid(args: Parameters<BotPlayer["chooseBid"]>, expert: () => Promise<BidHint>) {
      return suggest<BidHint>(async player => ({ bid: await player.chooseBid(...args), reason: "Recommended by BEN." }), expert);
    },
    play(context: Parameters<BotPlayer["chooseCard"]>[0], expert: () => Promise<PlayHint>) {
      return suggest<PlayHint>(async player => ({
        card: await player.chooseCard(context),
        reason: legalCards(context.hand, context.ledSuit).length === 1 ? "Only legal card." : "Recommended by BEN."
      }), expert);
    }
  };
}
