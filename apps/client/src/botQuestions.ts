import type { Bid, BotConfig, Card, DoubleDummySolver, Hand, PlayContext, PublicBid, Seat, SkillLevel, Vulnerability } from "@contractplay/core";
import { createBot, ONLINE_BOT, suggestBid, suggestPlay, type BidHint, type HintStyle, type PlayHint } from "@contractplay/bots";

/** Asks for the Expert of online tables, which never simulates, instead of solo's. */
type Online = Readonly<{ online?: boolean }>;
/** What the table asks the `sim` engine: a bot's call or card, or a hint for the player. Plain data, so a worker can answer. */
export type BotQuestions = {
  bid: Readonly<{ config: BotConfig; hand: Hand; auction: readonly PublicBid[]; seat: Seat; vulnerability: Vulnerability }> & Online;
  card: Readonly<{ config: BotConfig; context: PlayContext }> & Online;
  bidHint: Readonly<{ hand: Hand; auction: readonly PublicBid[]; seat: Seat; style: HintStyle; partnerSkill: SkillLevel; keyCards: boolean; vulnerability: Vulnerability }> & Online;
  playHint: Readonly<{ context: PlayContext; style: HintStyle }> & Online;
};
export type BotAnswers = { bid: Bid; card: Card; bidHint: BidHint; playHint: PlayHint };
export type BotQuestion = { [Kind in keyof BotQuestions]: Readonly<{ kind: Kind } & BotQuestions[Kind]> }[keyof BotQuestions];

/** Answers a question by simulation, or by the `sim` engine's rules alone when there is no solver. */
export function answerQuestion(question: BotQuestion, doubleDummy?: DoubleDummySolver): Promise<BotAnswers[keyof BotAnswers]> {
  const services = question.online ? ONLINE_BOT : doubleDummy ? { doubleDummy } : {};
  switch (question.kind) {
    case "bid": return createBot(question.config, services).chooseBid(question.hand, question.auction, question.seat, question.vulnerability);
    case "card": return createBot(question.config, services).chooseCard(question.context);
    case "bidHint": return suggestBid(question.hand, question.auction, question.seat, question.style, question.partnerSkill, question.keyCards, { ...services, vulnerability: question.vulnerability });
    case "playHint": return suggestPlay(question.context, { ...services, style: question.style });
  }
}
