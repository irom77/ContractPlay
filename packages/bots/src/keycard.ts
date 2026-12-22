import type { Bid, Hand, PublicBid, Seat } from "@contractplay/core";
import { LETTERS, createView, evaluate, isMajor, isSuit, levelOf, rank, toBid, toToken, type Eval, type Letter, type Style, type Token, type View } from "./auction.js";
import { shownBy } from "./inference.js";
import { notrumpStructure } from "./notrump.js";
import { askTrump, keyCardAsk, keyCardStep, queenAsk, type KeyCardAsk } from "./reading.js";

/**
 * Roman Key Card Blackwood, 1430 replies. The five key cards are the four aces and the king of trumps.
 *
 * - 4NT asks. 5C shows one or four key cards, 5D none or three, 5H two without the trump queen, 5S two with it.
 * - After 5C or 5D the cheapest suit that is not trumps asks for the trump queen. A return to trumps denies it; a side
 *   suit shows it with that king; 5NT shows it with no king to show below six of trumps.
 * - 5NT with a major agreed asks for side-suit kings: 6C none, 6D one, 6H two, 6S three. With a minor agreed, 5NT is to play.
 *
 * The trump suit comes from the public auction (`askTrump`), so both partners read the same one.
 */

/** Combined points at which the partnership looks for a grand slam once all the key cards are accounted for. */
const GRAND_POINTS = 31;

const keyCards = (h: Eval, trump: Letter): number => h.aces + h.count(trump, "K");
const sideKings = (h: Eval, trump: Letter): number => h.kings - h.count(trump, "K");

/** Bids the trump suit at a level, or passes when the auction already stands there. Past it, the nearest safe spot. */
function place(v: View, trump: Letter, level: number): Token {
  if (v.last === `${level}${trump}`) return "P";
  if (v.legal(`${level}${trump}`)) return `${level}${trump}`;
  if (level === 5 && !isMajor(trump) && v.legal("5N")) return "5N";
  return level < 7 && v.legal(`${level + 1}${trump}`) ? `${level + 1}${trump}` : "P";
}

function answer(h: Eval, v: View, ask: KeyCardAsk): Token | undefined {
  const { trump, calls } = ask;
  const last = calls.at(-1);
  const held = keyCards(h, trump);
  const long = h[trump] + shownBy(v, "partner").len[trump] >= 10;
  const queen = h.has(trump, "Q") || long;
  if (!last) return held === 2 ? (queen ? "5S" : "5H") : held === 0 || held === 3 ? "5D" : held === 5 ? "5D" : "5C";
  const step = keyCardStep({ ...ask, calls: calls.slice(0, -1) }, last);
  if (step === "queenAsk") {
    if (!queen) return place(v, trump, 5);
    const six = rank(`6${trump}`);
    const king = LETTERS.filter((suit) => suit !== trump && h.has(suit, "K")).map((suit) => v.cheapest(suit)).filter((token) => rank(token) < six)
      .sort((a, b) => rank(a) - rank(b))[0];
    return king ?? "5N";
  }
  if (step === "kingAsk") return `6${LETTERS[sideKings(h, trump)]}`;
  // The asker took an ambiguous reply for the lower count: with the higher one, go on to the slam.
  const high = (calls[0] === "5C" && held === 4) || (calls[0] === "5D" && held === 3 && shownBy(v, "me").min < 11);
  return calls.length === 2 && last === `5${trump}` && high ? place(v, trump, 6) : "P";
}

function continueAsk(h: Eval, v: View, { trump, calls }: KeyCardAsk): Token {
  const partner = shownBy(v, "partner");
  const held = keyCards(h, trump);
  const reply = calls[0]!;
  const theirs = reply === "5C" ? (held >= 2 || partner.min < 17 ? 1 : 4)
    : reply === "5D" ? (held >= 3 || partner.min < 11 ? 0 : 3) : 2;
  const total = held + theirs;
  const length = h[trump] + partner.len[trump];
  const ownQueen = h.has(trump, "Q") || length >= 10;
  const kings = sideKings(h, trump);
  const grandValues = total === 5 && h.hcp + partner.min >= GRAND_POINTS;
  const kingAskFits = isMajor(trump) && v.legal("5N");

  if (calls.length === 1) {
    if (!/^5[CDHS]$/.test(reply)) return "P";
    if (total <= 3) return place(v, trump, 5);
    const queen = ownQueen || reply === "5S" ? true : reply === "5H" ? false : undefined;
    const ask = queenAsk(reply, trump);
    // Missing a key card and the trump queen, the slam needs nine trumps to be a fair bet, so with nine there is no need to ask.
    if (queen === undefined && ask && v.legal(ask) && (total === 4 ? length < 9 && rank(ask) < rank(`5${trump}`) : grandValues)) return ask;
    if (total === 4) return queen === false && length < 9 ? place(v, trump, 5) : place(v, trump, 6);
    if (queen && grandValues) {
      if (kings === 3) return place(v, trump, 7);
      if (kingAskFits) return "5N";
    }
    return place(v, trump, 6);
  }

  const last = calls.at(-1)!;
  if (calls[1] === queenAsk(reply, trump) && calls.length === 3) {
    if (last[1] === trump) return total === 5 ? place(v, trump, 6) : "P";
    if (total < 5 || !grandValues) return place(v, trump, 6);
    if (kings + (isSuit(last[1]) ? 1 : 0) >= 3) return place(v, trump, 7);
    return kingAskFits ? "5N" : place(v, trump, 6);
  }
  if (calls.at(-2) === "5N" && isMajor(trump) && /^6[CDHS]$/.test(last)) {
    return place(v, trump, kings + LETTERS.indexOf(last[1] as Letter) >= 3 ? 7 : 6);
  }
  return "P";
}

/**
 * The call the key-card agreement requires, "pass" included, or undefined when no 4NT ask of our side is running (or
 * the opponents have bid over it).
 */
export function keyCardCall(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style): Bid | undefined {
  const v = createView(auction, seat, style, "expert");
  const { tokens } = v;
  const turn = tokens.length;
  if (turn < 3) return undefined;
  const h = evaluate(hand);
  const legal = (token: Token | undefined): Bid | undefined => token === undefined ? undefined : token === "P" || v.legal(token) ? toBid(token) : undefined;
  const ask = keyCardAsk(tokens, turn, style);
  if (ask) return legal(ask.at % 4 === turn % 4 ? continueAsk(h, v, ask) : answer(h, v, ask));
  // A 4NT that names no trump suit raises notrump: accept with a maximum.
  if (tokens[turn - 2] !== "4N" || tokens[turn - 1] !== "P" || !v.ours.some((token) => rank(token) > 0 && isSuit(token[1]))) return undefined;
  if (askTrump(tokens, turn - 2, style)) return undefined;
  return legal(notrumpStructure(h, v)) ?? (v.match(/^2C P 2D P 4N/) && h.hcp >= 5 ? legal("6N") : undefined);
}

/**
 * Whether to ask for key cards before bidding the slam `call`: 4NT must be legal and read as asking in that suit, the
 * hand must have no void (which key-card counts misjudge), and no reply may carry the auction past five of trumps
 * without the key cards for six.
 */
export function askBeforeSlam(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style, call: Bid): boolean {
  const token = toToken(call);
  const trump = token[1];
  if (rank(token) <= 0 || levelOf(token) !== 6 || !isSuit(trump)) return false;
  const v = createView(auction, seat, style, "expert");
  if (!v.legal("4N") || askTrump([...v.tokens, "4N"], v.tokens.length, style) !== trump) return false;
  const h = evaluate(hand);
  if (LETTERS.some((suit) => h[suit] === 0)) return false;
  return keyCards(h, trump) >= { S: 0, H: 2, D: 2, C: 3 }[trump];
}

const suitName: Readonly<Record<Letter, string>> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades" };

/** What a key-card call means, for a pair that plays them; undefined for any other call. */
export function explainKeyCards(auction: readonly PublicBid[], index: number, style: Style): string | undefined {
  const entry = auction[index];
  if (!entry || entry.bid === "pass") return undefined;
  const { tokens } = createView(auction.slice(0, index), entry.seat, style, "expert");
  const token = toToken(entry.bid);
  if (tokens.length === 0) return undefined;
  if (token === "4N") {
    const trump = askTrump([...tokens, token], tokens.length, style);
    if (!trump) {
      const suitNamed = tokens.some((other, at) => at % 2 === tokens.length % 2 && rank(other) > 0 && isSuit(other[1]));
      return suitNamed ? "Quantitative 4NT: invites a notrump slam. Partner passes with a minimum." : undefined;
    }
    return `Key-card Blackwood, ${suitName[trump]} agreed: asks how many of the five key cards (the aces and the ${suitName[trump].slice(0, -1)} king) partner holds.`;
  }
  const ask = keyCardAsk(tokens, tokens.length, style);
  if (!ask || rank(token) <= 0) return undefined;
  const trump = suitName[ask.trump];
  const step = keyCardStep(ask, token);
  if (step === "reply") {
    return {
      C: "Answers key-card Blackwood: one or four key cards.", D: "Answers key-card Blackwood: none or three key cards.",
      H: `Answers key-card Blackwood: two key cards without the queen of ${trump}.`, S: `Answers key-card Blackwood: two key cards and the queen of ${trump}.`
    }[token[1] as Letter];
  }
  if (step === "queenAsk") return `Asks for the queen of ${trump}. It says nothing about ${suitName[token[1] as Letter]}.`;
  if (step === "queenReply") {
    return token[1] === ask.trump ? `Denies the queen of ${trump}.`
      : isSuit(token[1]) ? `Shows the queen of ${trump} and the king of ${suitName[token[1]]}.` : `Shows the queen of ${trump}, with no side king to bid below six ${trump}.`;
  }
  if (step === "kingAsk") return "Asks for side-suit kings: the partnership holds all five key cards and is looking at a grand slam.";
  if (step === "kingReply") return `Answers the king ask: ${["no", "one", "two", "three"][LETTERS.indexOf(token[1] as Letter)]} side-suit king${token[1] === "D" ? "" : "s"}.`;
  if (token === "5N") return "To play in 5NT: too many key cards are missing for slam.";
  if (token[1] !== ask.trump) return undefined;
  if (levelOf(token) === 5) return "Signs off: too much is missing for slam. Partner passes unless the reply showed the higher number of key cards.";
  return levelOf(token) === 6 ? "Bids the slam: the partnership holds enough key cards." : "Bids the grand slam: the key cards and kings are all accounted for.";
}
