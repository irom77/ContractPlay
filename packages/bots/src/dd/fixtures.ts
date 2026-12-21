import type { Card, PlayContext, Rank, Seat, Suit } from "@contractplay/core";

const suitOf: Record<string, Suit> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
/** "HA" is the ace of hearts. */
export const card = (text: string): Card => ({ suit: suitOf[text[0]!]!, rank: text[1] as Rank });
const trick = (...plays: [Seat, string][]) => plays.map(([seat, text]) => ({ seat, card: card(text) }));

/**
 * Two tricks left at notrump, South declaring. South led the heart two and West played the three; dummy (North) holds
 * the ace and jack. North–South have five tricks, so 1NT needs both. East showed out of hearts earlier, so West's last
 * card is the king: the jack takes both tricks. Had East not shown out, East would hold the king two times in three,
 * and would have to play it under the ace.
 */
export function heartFinesse(options: Readonly<{ eastShowedOut?: boolean }> = {}): PlayContext {
  const tricks = [
    trick(["north", "H8"], ["east", "H7"], ["south", "H6"], ["west", "H5"]),
    trick(["north", "HQ"], ["east", options.eastShowedOut === false ? "H4" : "CA"], ["south", "HT"], ["west", "H9"]),
    trick(["east", "SK"], ["south", "SA"], ["west", "SQ"], ["north", options.eastShowedOut === false ? "CA" : "H4"]),
    trick(["east", "ST"], ["south", "SJ"], ["west", "S9"], ["north", "S8"]),
    trick(["east", "S6"], ["south", "S7"], ["west", "S5"], ["north", "S4"]),
    trick(["east", "CK"], ["south", "CQ"], ["west", "CJ"], ["north", "CT"]),
    trick(["east", "C9"], ["south", "C8"], ["west", "C7"], ["north", "C6"]),
    trick(["east", "C5"], ["south", "C4"], ["west", "C3"], ["north", "C2"]),
    trick(["east", "DA"], ["south", "DK"], ["west", "DQ"], ["north", "DJ"]),
    trick(["east", "DT"], ["south", "D9"], ["west", "D8"], ["north", "D7"]),
    trick(["east", "D6"], ["south", "D5"], ["west", "D4"], ["north", "D3"])
  ];
  return {
    seat: "north", hand: [card("HA"), card("HJ")], visibleHand: [card("D2")], declarer: "south",
    contract: { level: 1, strain: "notrump", declarer: "south", doubled: 0 },
    currentTrick: trick(["south", "H2"], ["west", "H3"]), ledSuit: "hearts",
    tricks, played: tricks.flat().map(({ card: played }) => played)
  };
}

/** The context without one of its optional facts. */
export function without(context: PlayContext, key: "tricks" | "declarer"): PlayContext {
  const rest: Partial<Record<keyof PlayContext, unknown>> = { ...context };
  delete rest[key];
  return rest as PlayContext;
}
