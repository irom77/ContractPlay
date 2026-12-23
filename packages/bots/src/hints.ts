import { SEATS, cardId, type Bid, type Card, type DoubleDummySolver, type Hand, type PlayContext, type PublicBid, type Seat, type SkillLevel, type Suit, type Vulnerability } from "@contractplay/core";
import { afterStrongNotrump, puppetStayman } from "./notrump.js";
import { explainKeyCards } from "./keycard.js";
import { meaningOf, type BidMeaning, type Forcing } from "./meaning.js";
import { createBot, type BidDecision, type BotServices } from "./player.js";
import { endgameChoice, type EndgameOptions } from "./dd/endgame.js";
import { leadChoice, type LeadChoice } from "./lead.js";
import { pimcChoice, type PimcOptions } from "./pimc.js";

/**
 * Hints for a human player: what a call means, which call or card the Expert bot would choose, and why.
 *
 * Bid meanings are read from the public auction alone, following standard SAYC / 2-over-1 agreements. They cover the
 * common situations; anything else falls back to a plain natural description rather than a guess at a convention.
 */

export type HintStyle = "SAYC" | "2/1";
export type BidHint = Readonly<{ bid: Bid; reason: string }>;
export type PlayHint = Readonly<{ card: Card; reason: string }>;

type Strain = Suit | "notrump";
type Contract = Readonly<{ level: number; strain: Strain }>;
type Placed = Contract & Readonly<{ seat: Seat; index: number }>;
type AuctionView = Readonly<{
  prior: readonly PublicBid[];
  me: Seat;
  partner: Seat;
  bids: readonly Placed[];
  ours: readonly Placed[];
  theirs: readonly Placed[];
  style: HintStyle;
  /** Whether the bidder uses the Expert bot's extra conventions: splinters, Reverse Drury and Lebensohl. */
  expert: boolean;
  puppet: boolean;
  /** How far the system makes the call forcing, and whether it is artificial (see `meaning.ts`). */
  forcing: Forcing;
  artificial: boolean;
  /** The bidder passed before anyone opened, so holds less than an opening bid. */
  passedHand: boolean;
}>;

const strainOrder: readonly Strain[] = ["clubs", "diamonds", "hearts", "spades", "notrump"];
const honorPoints: Readonly<Record<string, number>> = { A: 4, K: 3, Q: 2, J: 1 };
const rankValue = (rank: string): number => "23456789TJQKA".indexOf(rank);
const partnerOf = (seat: Seat): Seat => SEATS[(SEATS.indexOf(seat) + 2) % SEATS.length]!;
const isMajor = (strain: Strain): boolean => strain === "hearts" || strain === "spades";
const isSuit = (strain: Strain): strain is Suit => strain !== "notrump";
const order = (contract: Contract): number => contract.level * 5 + strainOrder.indexOf(contract.strain);
const isGame = ({ level, strain }: Contract): boolean => level >= (strain === "notrump" ? 3 : isMajor(strain) ? 4 : 5);
const label = ({ level, strain }: Contract): string => `${level}${strain === "notrump" ? "NT" : { clubs: "♣", diamonds: "♦", hearts: "♥", spades: "♠" }[strain]}`;

function parse(bid: Bid): Contract | undefined {
  const match = /^([1-7])(clubs|diamonds|hearts|spades|notrump)$/.exec(bid);
  return match ? { level: Number(match[1]), strain: match[2] as Strain } : undefined;
}

/** Lowest level at which `strain` can legally be bid over `last`. */
function cheapestLevel(strain: Strain, last: Contract | undefined): number {
  if (!last) return 1;
  return strainOrder.indexOf(strain) > strainOrder.indexOf(last.strain) ? last.level : last.level + 1;
}

export function highCardPoints(hand: Hand): number {
  return hand.reduce((total, card) => total + (honorPoints[card.rank] ?? 0), 0);
}

const forcingText: Readonly<Record<Forcing, string>> = { none: "", oneRound: " Forcing for one round.", game: " Forcing to game." };

/** Adds the most points the caller can hold, where the auction limits them and the explanation leaves it open. */
function withLimit(text: string, { call, hcp, artificial }: BidMeaning, passedHand: boolean): string {
  // A hand that opens has 12 points, so one that passed first has at most 11.
  const most = passedHand ? Math.min(hcp[1], 11) : hcp[1];
  if (most > 17) return text;
  if (!/point/.test(text)) return artificial || call === "redouble" ? text : `${text} Up to ${most} points.`;
  return text.replace(/(\d+)\+ points/, (open, least: string) => Number(least) < most ? `${least}–${most} points` : open);
}

/**
 * The meaning of the call at `index` in `auction`, judged from the calls made before it. `skill` is the level of the
 * player who made the call: only Expert uses splinters, Reverse Drury and Lebensohl. `keyCards` says whether the
 * caller's pair plays key-card Blackwood (see `keycard.ts`) instead of plain Blackwood.
 *
 * The names and purposes of calls are written here; how forcing a call is, and the most points it can hold, come from
 * `meaningOf`, which the bots bid by. `explain.test.ts` checks the points, lengths and forcing claims against bot hands.
 */
export function explainBid(auction: readonly PublicBid[], index: number, style: HintStyle = "SAYC", skill: SkillLevel = "expert", partnerSkill = skill, keyCards = false): string {
  const entry = auction[index];
  if (!entry) return "";
  const keyCard = keyCards ? explainKeyCards(auction, index, style) : undefined;
  if (keyCard) return keyCard;
  const meaning = meaningOf(auction, index, style);
  const opened = auction.findIndex(({ bid }) => bid !== "pass");
  const passedHand = opened >= 0 && auction.slice(0, Math.min(opened, index)).some(({ seat }) => seat === entry.seat);
  return withLimit(describe(auction, index, style, skill, partnerSkill, meaning, passedHand), meaning, passedHand);
}

function describe(auction: readonly PublicBid[], index: number, style: HintStyle, skill: SkillLevel, partnerSkill: SkillLevel, { forcing, artificial }: BidMeaning, passedHand: boolean): string {
  const entry = auction[index]!;
  const prior = auction.slice(0, index);
  const me = entry.seat;
  const partner = partnerOf(me);
  const bids = prior.flatMap((call, position) => {
    const contract = parse(call.bid);
    return contract ? [{ ...contract, seat: call.seat, index: position }] : [];
  });
  const ours = bids.filter(({ seat }) => seat === me || seat === partner);
  const theirs = bids.filter(({ seat }) => seat !== me && seat !== partner);
  const view: AuctionView = { prior, me, partner, bids, ours, theirs, style, expert: skill === "expert", puppet: puppetStayman(prior, skill, partnerSkill), forcing, artificial, passedHand };

  if (entry.bid === "pass") return explainPass(view);
  if (entry.bid === "double") return explainDouble(view);
  if (entry.bid === "redouble") return explainRedouble(view);
  const call = parse(entry.bid);
  if (!call) return "";
  if (!bids.length) return explainOpening(call, prior.length, skill === "advanced" || skill === "expert");
  if (!ours.length) return explainOvercall(view, call);
  const conventional = explainConvention(view, call);
  if (conventional) return conventional;
  if (ours.length === 1 && ours[0]!.seat === partner) {
    const doubled = prior.findIndex(({ seat, bid }) => seat === me && bid === "double");
    if (doubled >= 0 && doubled < ours[0]!.index) return explainAfterDouble(view, call);
    if (lastCallBy(view, partner) === "double" && prior.every(({ seat, bid }) => seat !== me || bid === "pass")) return explainReopeningAnswer(view, call);
    return theirs.some(({ index: position }) => position < ours[0]!.index) ? explainAdvance(view, call) : explainResponse(view, call);
  }
  return explainLaterBid(view, call);
}

function lastCallBy(view: AuctionView, seat: Seat): Bid | undefined {
  return [...view.prior].reverse().find((call) => call.seat === seat)?.bid;
}

/** A strong hand's bid after its takeout double and partner's answer. */
function explainAfterDouble(view: AuctionView, call: Contract): string {
  const answer = view.ours[0]!;
  const suit = isSuit(call.strain) ? call.strain : undefined;
  if (suit && suit === answer.strain) {
    if (isGame(call)) return `Raises partner's answer to the double to game in ${suit}: a fit and a strong hand.`;
    const jump = call.level - cheapestLevel(suit, view.bids.at(-1));
    return `Raises partner's answer to the double: ${suit.slice(0, -1)} support, usually four cards, and extra strength: about ${jump > 0 ? "16–20" : "13–18"} points. Invites game.`;
  }
  if (suit && view.theirs.some(({ strain }) => strain === suit)) return "Cue bid of their suit: a strong hand asking partner to say more. It is not an offer to play there.";
  if (suit) return `Doubled first, then bid a suit: ${view.passedHand ? "" : "a strong hand, usually 17+ points, with "}five or more ${suit}.`;
  if (isGame(call)) return "Doubled first, then bid notrump: a strong hand with their suit stopped. To play.";
  return `Doubled first, then bid notrump: ${call.level - cheapestLevel("notrump", view.bids.at(-1)) > 0 ? "21–23" : "18–20"} points, balanced, with their suit stopped. Too strong for a 1NT overcall.`;
}

/** Responder, who passed, answering opener's reopening double. */
function explainReopeningAnswer(view: AuctionView, call: Contract): string {
  const suit = isSuit(call.strain) ? call.strain : undefined;
  if (suit === view.ours[0]!.strain) return `Answers the reopening double: prefers partner's ${suit}. It may be a very weak hand.`;
  if (suit) return `Answers the reopening double with the best suit, usually four or more ${suit}. It may be a weak hand.`;
  return "Answers the reopening double: balanced, with their suit stopped.";
}

function explainOpening({ level, strain }: Contract, passes: number, opensLight: boolean): string {
  // Advanced and Expert open some hands short of 12 points (`lightOpening` in `constructive.ts`).
  const light = !opensLight ? "" : passes < 2 ? " A shapely hand with a good five-card or longer suit may open on 11."
    : passes === 2 ? " In third seat a good five-card or longer suit may open on 10–11." : " In fourth seat a hand with a long suit may open on 10–11.";
  if (level === 1 && strain === "notrump") return "Opening 1NT: 15–17 points and a balanced hand.";
  if (level === 1) return isMajor(strain)
    ? `Opening bid: 12–21 points with at least five ${strain}.${light}`
    : `Opening bid: 12–21 points with at least three ${strain} and no five-card major.${light}`;
  if (level === 2 && strain === "clubs") return "Strong and artificial: a balanced hand with 22+ points, or a long suit and a hand that can nearly make game alone, sometimes with far fewer. It says nothing about clubs, and partner must respond.";
  if (level === 2 && strain === "notrump") return "Opening 2NT: 20–21 points and a balanced hand.";
  if (level === 2) return `Weak two: a good six-card ${strain.slice(0, -1)} suit and about 5–11 points.`;
  if (level === 3 && strain === "notrump") return "Opening 3NT: 25–27 points and a balanced hand.";
  if (level === 3) return `Preempt: a seven-card ${strain.slice(0, -1)} suit and less than opening strength. It uses up the opponents' bidding room.`;
  if (level === 4 && isSuit(strain)) return `Preempt: an eight-card ${strain.slice(0, -1)} suit and less than opening strength.`;
  return "A high-level opening, bid to play there.";
}

function explainPass(view: AuctionView): string {
  const { bids, ours, theirs, prior, partner } = view;
  const last = bids.at(-1);
  if (!last) return "Not enough to open: fewer than 12 points and no long suit worth a preempt.";
  if (!ours.length) {
    const partnerDoubled = lastCallBy(view, partner) === "double" && prior.at(-1)?.bid === "pass";
    return partnerDoubled
      ? `Leaves partner's double in: good ${last.strain === "notrump" ? "defence" : last.strain} and a wish to defend ${label(last)}.`
      : "No overcall or takeout double to make with this hand.";
  }
  const myCalls = prior.filter(({ seat }) => seat === view.me);
  if (ours.length === 1 && ours[0]!.seat === partner && !theirs.length && myCalls.every(({ bid }) => bid === "pass") && prior.at(-1)?.bid === "pass") {
    const opening = ours[0]!;
    if (opening.level === 2 && opening.strain === "clubs") return "Partner’s strong 2♣ opening is forcing. You must respond, even with a weak hand.";
    if (opening.level === 1 && isSuit(opening.strain)) return "Fewer than 6 points: too weak to respond to the opening bid.";
    if (opening.strain === "notrump") return "No interest in game opposite the notrump opening, and no long major to show.";
    return `No interest in going past ${label(opening)}.`;
  }
  return last.seat === view.me || last.seat === partner
    ? `Nothing more to say: content to play in ${label(last)}.`
    : `Nothing more to say: leaves the opponents in ${label(last)}.`;
}

function explainDouble(view: AuctionView): string {
  const { bids, ours, theirs, prior, me, partner } = view;
  const target = bids.at(-1);
  if (!target) return "Double.";
  if (target.strain === "notrump") return `Penalty double: expects to defeat ${label(target)}.`;
  const penalty = `Penalty double: expects to defeat ${label(target)}, with good ${target.strain} or general strength.`;
  const myEarlierBids = ours.filter(({ seat }) => seat === me);
  if (!ours.length && order(target) <= order({ level: 4, strain: "hearts" })) {
    const theirSuits = [...new Set(theirs.map(({ strain }) => strain).filter(isSuit))];
    const balancing = prior.length >= 3 && prior.slice(-2).every(({ bid }) => bid === "pass") && prior.at(-3)?.seat !== partner;
    return `Takeout double: about opening strength, short in ${theirSuits.join(" and ")}, with support for the unbid suits.${view.passedHand ? "" : " Or a strong hand, about 17+ points of any shape."} It asks partner to bid.${balancing ? " In the pass-out seat it can be a little lighter." : ""}`;
  }
  const overcall = theirs.length === 1 ? theirs[0]! : undefined;
  if (ours.length === 1 && ours[0]!.seat === partner && ours[0]!.level === 1 && isSuit(ours[0]!.strain) && overcall && overcall.index > ours[0]!.index && overcall.level <= 2) {
    const unbidMajors = (["hearts", "spades"] as const).filter((suit) => suit !== ours[0]!.strain && suit !== overcall.strain);
    return `Negative double: 6+ points with ${unbidMajors.length === 2 ? "four cards in one or both majors" : unbidMajors.length === 1 ? `four ${unbidMajors[0]}` : "the unbid suits"}. It is for takeout, not penalties.`;
  }
  const response = ours[1];
  if (ours.length === 1 && ours[0]!.seat === me && ours[0]!.level === 1 && isSuit(ours[0]!.strain) && isSuit(target.strain) && target.level <= 3 &&
    prior.slice(-2).every(({ bid }) => bid === "pass") && prior.every(({ bid }) => bid !== "double")) {
    return `Reopening double: short in ${target.strain}, with support for the unbid suits. For takeout, and partner may pass with good ${target.strain}.`;
  }
  if (ours.length === 2 && myEarlierBids.length === 1 && ours[0]!.seat === me && response && isMajor(response.strain) && response.level === 1 && overcall && overcall.index > response.index && overcall.level <= 2) {
    return `Support double: exactly three-card support for partner's ${response.strain}.`;
  }
  return penalty;
}

function explainRedouble(view: AuctionView): string {
  const { ours, theirs, partner } = view;
  if (ours.length === 1 && ours[0]!.seat === partner && ours[0]!.level === 1 && !theirs.length) {
    return "Redouble: 10+ points. It tells partner the hand belongs to your side.";
  }
  return "Redouble: confident the doubled contract will make.";
}

function explainOvercall(view: AuctionView, call: Contract): string {
  const { theirs, partner, prior } = view;
  const opening = theirs[0]!;
  const last = theirs.at(-1)!;
  const theirSuits = new Set(theirs.map(({ strain }) => strain));
  const jump = call.level - cheapestLevel(call.strain, last);
  const suit = isSuit(call.strain) ? call.strain : undefined;

  if (lastCallBy(view, partner) === "double" && prior.filter(({ seat }) => seat === view.me).every(({ bid }) => bid === "pass")) {
    const doubledAt = prior.map(({ seat, bid }) => seat === partner && bid === "double").lastIndexOf(true);
    // A double in the pass-out seat can be lighter, so the answers to it are stronger.
    const balancing = prior.slice(Math.max(0, doubledAt - 2), doubledAt).every(({ bid }) => bid === "pass");
    if (isGame(call)) return "Bids game opposite partner's takeout double: to play.";
    if (suit && theirSuits.has(suit)) return "Cue bid of their suit: about 11+ points, forcing. It asks the doubler to describe their hand.";
    if (!suit) return call.level === 1
      ? `Answers the takeout double: ${balancing ? "9–13" : "6–10"} points, balanced, with a stopper in their suit.`
      : `Answers the takeout double: ${jump > 0 ? balancing ? "about 14" : "9–11" : balancing ? "11–13" : "8–11"} points, balanced, with a stopper in their suit. Invites game.`;
    return jump > 0
      ? `Jump reply to the takeout double: ${balancing ? "11–14" : "8–11"} points with four or more ${suit}. Invites game.`
      : `Answers the takeout double: the best unbid suit, with 0–${balancing ? 11 : call.level >= 3 ? 10 : 8} points. Partner asked for a bid, so this promises nothing.`;
  }
  if (!suit) {
    if (call.level === 1) return `1NT overcall: ${prior.length > 2 && prior.slice(-2).every(({ bid }) => bid === "pass") ? "11–14 points in the pass-out seat" : "15–18 points"}, balanced, with a stopper in their suit.`;
    if (call.level === 2 && opening.level === 1 && theirs.length === 1 && jump > 0) return "Unusual 2NT: at least five cards in each of the two lowest unbid suits.";
    return isGame(call) ? "Bid to play, with their suit well stopped." : "Natural: a strong balanced hand with their suit stopped.";
  }
  if (theirSuits.has(suit)) {
    if (theirs.length === 1 && opening.level === 1 && jump === 0) return isMajor(suit)
      ? `Michaels cue bid: at least five ${suit === "hearts" ? "spades" : "hearts"} and five cards in a minor.`
      : "Michaels cue bid: at least five cards in each major.";
    return "Cue bid of their suit: a strong hand, forcing. It is not an offer to play there.";
  }
  if (isGame(call)) return `Bids game in ${suit}: a long suit, to play.`;
  if (opening.level === 1 && opening.strain === "notrump" && theirs.length === 1 && call.level === 2) return `Natural overcall of 1NT: a good ${suit.slice(0, -1)} suit, usually six or more cards, and about 8–15 points.`;
  if (jump > 0) return `Weak jump overcall: a ${call.level >= 3 ? "seven" : "six"}-card ${suit.slice(0, -1)} suit and less than opening strength.`;
  return call.level === 1
    ? `Overcall: five or more ${suit} and about 8–17 points.`
    : `Overcall: a good suit of five or more ${suit} and about 10–17 points.`;
}

const aceAnswers = ["No aces (or all four).", "One ace.", "Two aces.", "Three aces."];
const kingAnswers = ["No kings (or all four).", "One king.", "Two kings.", "Three kings."];

/** Whether the 4NT at `asked` was Blackwood rather than a quantitative raise of notrump. */
function isBlackwood(view: AuctionView, asked: Placed): boolean {
  const before = view.ours.filter(({ index }) => index < asked.index);
  const partnersLast = before.filter(({ seat }) => seat !== asked.seat).at(-1);
  return asked.level === 4 && asked.strain === "notrump" && before.some(({ strain }) => strain !== "notrump") && partnersLast?.strain !== "notrump";
}

function explainNotrump(ours: readonly Placed[], me: Seat, partner: Seat, call: Contract, strong: boolean): string | undefined {
  const first = ours[0];
  // Stayman, transfers and Gerber over a natural 1NT / 2NT opening that the opponents have left alone.
  if (first?.strain === "notrump" && first.level <= 2) {
    const base = first.level + 1;
    const at = (level: number, strain: Strain) => call.level === level && call.strain === strain;
    const opener = first.level === 1 ? "1NT" : "2NT";
    if (ours.length === 1 && first.seat === partner) {
      if (at(base, "clubs")) return `Stayman: asks the ${opener} bidder for a four-card major. It says nothing about clubs.`;
      if (at(base, "diamonds")) return `Jacoby transfer: five or more hearts. Partner is asked to bid ${base}♥.`;
      if (at(base, "hearts")) return `Jacoby transfer: five or more spades. Partner is asked to bid ${base}♠.`;
      if (at(4, "clubs")) return "Gerber: asks how many aces partner holds.";
      if (at(4, "notrump")) return "Quantitative 4NT: invites 6NT. Partner passes with a minimum and bids 6NT with a maximum.";
      if (first.level === 1) {
        if (at(2, "spades")) {
          return "Natural 2♠: a weak hand with a six-card spade suit, to play.";
        }
        if (at(2, "notrump")) return "Invites game: 8–9 points, balanced. Partner passes with a minimum or bids 3NT with a maximum.";
        if (at(3, "notrump")) return "Bids game: 10–15 points with no interest in a major-suit fit. To play.";
        if (at(4, "diamonds")) return "Texas transfer: six or more hearts and enough for game. Partner is asked to bid 4♥.";
        if (at(4, "hearts")) return "Texas transfer: six or more spades and enough for game. Partner is asked to bid 4♠.";
        if (call.level === 3 && isSuit(call.strain)) return isMajor(call.strain)
          ? `A six-card ${call.strain.slice(0, -1)} suit with slam interest. Forcing.`
          : `A six-card ${call.strain.slice(0, -1)} suit and an invitation to game.`;
      } else if (at(4, "diamonds") && !strong) return "Texas transfer: six or more hearts. Partner is asked to bid 4♥.";
      else if (at(4, "hearts") && !strong) return "Texas transfer: six or more spades. Partner is asked to bid 4♠.";
      else if (at(3, "notrump")) return `Bids game opposite ${strong ? "22–24" : "20–21"} points, with no interest in a major-suit fit. To play.`;
    }
    if (ours.length === 2 && first.seat === me && ours[1]!.seat === partner) {
      const asked = ours[1]!;
      const was = (level: number, strain: Strain) => asked.level === level && asked.strain === strain;
      if (was(base, "clubs")) {
        if (at(base, "diamonds")) return "Answers Stayman: no four-card major.";
        if (at(base, "hearts")) return "Answers Stayman: four hearts (and possibly four spades as well).";
        if (at(base, "spades")) return "Answers Stayman: four spades, but not four hearts.";
      }
      for (const [from, to] of [["diamonds", "hearts"], ["hearts", "spades"]] as const) {
        if (was(base, from) || was(4, from)) {
          if (at(asked.level, to)) return `Completes the transfer to ${to}, as partner asked. It shows nothing extra.`;
          if (asked.level === base && at(base + 1, to)) return `Jumps in the transfer suit: four-card ${to.slice(0, -1)} support and a maximum.`;
        }
      }
      if (first.level === 1 && was(2, "notrump") && at(3, "notrump")) return "Accepts the invitation: a maximum 1NT opening.";
      if (was(4, "clubs")) {
        const answer = ["diamonds", "hearts", "spades", "notrump"].indexOf(call.strain);
        if (call.level === 4 && answer >= 0) return `Answers Gerber: ${aceAnswers[answer]!.toLowerCase()}`;
      }
    }
  }
}

/** Stayman, and in the pass-out seat transfers, over partner's 1NT overcall, with the overcaller's answers. */
function explainNotrumpOvercall(view: AuctionView, call: Contract): string | undefined {
  const { ours, theirs, me, partner, prior } = view;
  const first = ours[0]!;
  if (first.level !== 1 || first.strain !== "notrump" || theirs.length !== 1 || theirs[0]!.index > first.index || theirs[0]!.level > 1 || call.level !== 2) return undefined;
  if (prior.some(({ bid }, index) => index > theirs[0]!.index && bid !== "pass" && !ours.some((bidOfOurs) => bidOfOurs.index === index))) return undefined;
  const balancing = first.index - theirs[0]!.index === 3;
  if (ours.length === 1 && first.seat === partner) {
    if (call.strain === "clubs") return `Stayman: asks the 1NT overcaller for a four-card major, with ${balancing ? "12+" : "8+"} points. It says nothing about clubs.`;
    if (call.strain === "notrump") return `Invites game opposite the 1NT overcall: ${balancing ? "12–13" : "8–9"} points, balanced.`;
  }
  const asked = ours.length === 1 ? undefined : ours[1]!.strain;
  const systemsOn = asked === undefined ? balancing && (call.strain === "diamonds" || call.strain === "hearts")
    : ours.length === 2 && first.seat === me && (asked === "clubs" || balancing);
  return systemsOn ? explainNotrump(ours, me, partner, call, false) : undefined;
}

function explainConvention(view: AuctionView, call: Contract): string | undefined {
  const { ours, me, partner, prior } = view;
  const first = ours[0]!;
  const rhoPassed = prior.at(-1)?.bid === "pass";
  const partnersLast = ours.filter(({ seat }) => seat === partner).at(-1);

  if (view.puppet) {
    if (ours.length === 1 && call.level === 3 && call.strain === "clubs")
      return "Puppet Stayman asks about four- and five-card majors. It says nothing about clubs.";
    if (ours[1]?.level === 3 && ours[1].strain === "clubs") {
      if (ours.length === 2 && call.level === 3) {
        if (call.strain === "diamonds") return "Puppet Stayman shows at least one four-card major and no five-card major.";
        if (call.strain === "notrump") return "Puppet Stayman shows no four- or five-card major.";
        if (isMajor(call.strain)) return `Puppet Stayman shows five ${call.strain}.`;
      }
      if (ours.length === 3 && ours[2]?.strain === "diamonds") {
        if (call.level === 4 && call.strain === "diamonds") return "Puppet Stayman shows both four-card majors.";
        if (call.level === 3 && isMajor(call.strain)) return `Puppet Stayman shows four ${call.strain === "hearts" ? "spades" : "hearts"}.`;
      }
    }
  }

  if (prior.slice(0, first.index).every(c => c.bid === "pass") &&
      prior.slice(first.index + 1).every(({ bid, seat }, at) => seat === me || seat === partner || bid === "pass" || (at === 0 && first.level === 1 && bid === "double"))) {
    const strong = afterStrongNotrump(prior);
    const meaning = explainNotrump(strong ? ours.slice(2) : ours, me, partner, call, strong);
    if (meaning) return meaning;
  }
  const overcalled = explainNotrumpOvercall(view, call);
  if (overcalled) return overcalled;

  if (call.level === 4 && call.strain === "notrump") {
    if (partnersLast?.strain === "notrump") return "Quantitative 4NT: invites a notrump slam. Partner passes with a minimum.";
    if (ours.some(({ strain }) => strain !== "notrump")) return "Blackwood: asks how many aces partner holds.";
  }
  if (partnersLast && rhoPassed && partnersLast.index === prior.length - 2) {
    const answer = ["clubs", "diamonds", "hearts", "spades"].indexOf(call.strain);
    if (isBlackwood(view, partnersLast) && call.level === 5 && answer >= 0) return `Answers Blackwood: ${aceAnswers[answer]!.toLowerCase()}`;
    const myAsk = ours.filter(({ seat }) => seat === me).at(-1);
    if (partnersLast.level === 5 && partnersLast.strain === "notrump" && call.level === 6 && answer >= 0) {
      const partnersAsk = ours.filter(({ seat, index }) => seat === partner && index < partnersLast.index).at(-1);
      if (partnersAsk && isBlackwood(view, partnersAsk) && myAsk) return `Answers the king ask: ${kingAnswers[answer]!.toLowerCase()}`;
    }
  }
  if (call.level === 5 && call.strain === "notrump") {
    const myAsk = ours.filter(({ seat }) => seat === me).at(-1);
    if (myAsk && isBlackwood(view, myAsk)) return "Asks for kings: the partnership holds all four aces and is looking at a grand slam.";
  }
  return undefined;
}

function explainResponse(view: AuctionView, call: Contract): string {
  const { ours, theirs, prior, me, style } = view;
  const opening = ours[0]!;
  const forcing = forcingText[view.forcing];
  const contested = theirs.length > 0 || prior.slice(opening.index + 1).some(({ bid }) => bid === "double");
  const passedHand = prior.slice(0, opening.index).some(({ seat }) => seat === me);
  const twoOverOne = style === "2/1" && !contested && !passedHand;
  const jump = call.level - cheapestLevel(call.strain, theirs.at(-1) ?? opening);
  const suit = isSuit(call.strain) ? call.strain : undefined;
  const openedSuit = isSuit(opening.strain) ? opening.strain : undefined;

  if (opening.level === 2 && opening.strain === "clubs") {
    if (call.level === 2 && call.strain === "diamonds") return "Waiting bid: artificial, saying nothing about diamonds. It lets the strong hand describe itself.";
    return suit ? `Positive response: 8+ points with a good suit of five or more ${suit}.` : "Positive response: 8+ points and a balanced hand.";
  }
  if (opening.level >= 2 && openedSuit) {
    const weakTwo = opening.level === 2;
    if (suit === openedSuit) return isGame(call) ? "Raises the preempt to game: to play, either to make or to shut the opponents out." : "Raises the preempt: makes life harder for the opponents. It is not an invitation.";
    if (weakTwo && call.level === 2 && !suit) return "Asks the weak-two bidder for a feature (an ace or king in a side suit). Forcing, with interest in game.";
    if (!suit) return "Bid to play in notrump opposite the preempt.";
    return `New suit over the preempt: five or more ${suit}.${forcing}`;
  }
  if (opening.strain === "notrump" && opening.level === 1 && theirs.length === 1 && theirs[0]!.level === 2) {
    const overcalled = theirs[0]!.strain;
    if (suit && suit === overcalled) return "Cue bid of their suit: forcing to game, and asks the 1NT opener for a four-card major.";
    if (!suit && call.level === 2) return view.expert
      ? "Lebensohl 2NT: artificial. It asks the 1NT opener to bid 3♣ so that responder can then describe their hand."
      : "2NT: about 8–9 points with their suit stopped. Invites game.";
    if (!suit) return "3NT: to play.";
    return call.level === 2
      ? `Natural: five or more ${suit}, wanting to play there. Not forcing.`
      : isGame(call) ? `Bids game in ${suit}: to play.`
      : prior.slice(opening.index).some(({ seat, bid }) => seat === me && bid === "pass") ? `Competes in a long suit: five or more ${suit}, too weak to bid the first time. Not forcing.`
      : `Five or more ${suit} with game values.${forcing}`;
  }
  if (!openedSuit || opening.level !== 1) return explainLaterBid(view, call);

  // They can bid partner's suit too (Michaels); naming it then is still a raise.
  if (suit && suit !== openedSuit && theirs.some(({ strain }) => strain === suit)) return `Cue bid of their suit: a good raise of partner's ${openedSuit}, with 10+ points and support. Not an offer to play in ${suit}.`;
  if (view.expert && !contested && passedHand && isMajor(openedSuit) && opening.index >= 2 && call.level === 2 && suit === "clubs") {
    return `Reverse Drury: a passed hand with about 8–11 points and ${openedSuit.slice(0, -1)} support. Artificial; it asks whether the opening was full strength.`;
  }
  if (suit === openedSuit) {
    const support = isMajor(suit) ? "three" : "four";
    if (isGame(call)) return isMajor(suit) ? `Raises to game in ${suit}: a fit and enough to play there.` : `Bids game in ${suit}: to play.`;
    if (jump === 0) return `${contested ? `Raise: about ${call.level === 3 && theirs.at(-1)?.level === 3 ? "5–13" : "5–9"}` : "Single raise: 6–10"} points with at least ${support}-card ${suit.slice(0, -1)} support.`;
    return contested
      ? `Jump raise in competition: at least three-card ${suit.slice(0, -1)} support and at most about 9 points, to crowd the bidding.`
      : `Limit raise: 10–12 points with at least ${support}-card ${suit.slice(0, -1)} support. Invites game.`;
  }
  if (!suit) {
    if (call.level === 1) return twoOverOne && isMajor(openedSuit)
      ? "Forcing 1NT: 6–12 points, no suit to show at the one level. Opener bids again, except with a light opening of about 11 points."
      : `1NT response: 6–10 points${contested ? " with a stopper in their suit" : ", no suit to show at the one level"}. Not forcing.`;
    if (call.level === 2) return contested
      ? "2NT: 10–12 points, balanced, with a stopper in their suit. Invites game."
      : isMajor(openedSuit)
        ? `Jacoby 2NT: four-card ${openedSuit.slice(0, -1)} support and 13+ points. Forcing to game; asks opener to show a short suit.`
        : "2NT response: balanced with no four-card major and 10–12 points. Invites game.";
    if (!contested && !isMajor(openedSuit) && call.level === 3) return "3NT: 13 or more points and no four-card major to show. To play.";
    return "3NT: balanced with game values and no major-suit fit. To play.";
  }
  const splinter = openedSuit === "hearts" ? call.level === 3 && suit !== "hearts" : openedSuit === "spades" && call.level === 4 && suit !== "spades";
  if (view.expert && !contested && splinter) return `Splinter: a game-forcing raise of ${openedSuit} with four-card support and a singleton or void in ${suit}.`;
  if (jump >= 1) return contested
    ? `Jump in a new suit: a long, good ${suit.slice(0, -1)} suit.`
    : twoOverOne
      ? `Jump shift: 13+ points with five or more ${suit}. Forcing to game.`
      : `Jump shift: a very strong hand (about 19+ points) with five or more ${suit}. Forcing to game, with slam interest.`;
  if (call.level === 1) return `New suit: ${suit === "spades" && theirs.at(-1)?.strain === "hearts" ? "five" : "four"} or more ${suit} and 6+ points.${forcing}`;
  if (contested) return `New suit at the ${call.level === 2 ? "two" : "three"} level: five or more ${suit} and ${call.level === 2 ? "10+" : "about 12+"} points.${forcing}`;
  if (twoOverOne && isMajor(openedSuit)) return `Two-over-one: 13+ points with four or more ${suit}. Forcing to game.`;
  return `New suit at the two level: 10+ points with four or more ${suit}.${forcing}`;
}

function explainAdvance(view: AuctionView, call: Contract): string {
  const { ours, theirs } = view;
  const overcall = ours[0]!;
  const opening = theirs[0]!;
  const theirSuits = new Set(theirs.map(({ strain }) => strain));
  const jump = call.level - cheapestLevel(call.strain, theirs.at(-1)!.index > overcall.index ? theirs.at(-1)! : overcall);
  const suit = isSuit(call.strain) ? call.strain : undefined;
  const twoSuited = overcall.strain === opening.strain ? "Michaels cue bid" : overcall.strain === "notrump" && overcall.level === 2 && opening.level === 1 ? "Unusual 2NT" : undefined;

  if (twoSuited) {
    if (suit && theirSuits.has(suit)) return `Cue bid after partner's ${twoSuited}: asks partner to say more about their hand. It is not an offer to play there.`;
    if (!suit) return call.level === 2 ? "Asks partner which minor they hold alongside the major." : "Bid to play in notrump.";
    return isGame(call) ? `Bids game in one of the suits partner showed: to play.` : `Chooses ${suit} from the two suits partner showed with the ${twoSuited}. It may be a very weak hand.`;
  }
  if (suit && suit !== overcall.strain && theirSuits.has(suit)) {
    // Over a direct 1NT overcall 2♣ is Stayman, and the opened suit itself is a place to play.
    if (overcall.strain === "notrump" && overcall.level === 1 && theirs.length === 1 && !view.artificial) return `Natural, even though they opened the suit: ${suit === "clubs" ? "six" : "five"} or more ${suit} and fewer than 10 points. To play.`;
    return `Cue bid of their suit: a good raise of partner's ${overcall.strain === "notrump" ? "overcall" : overcall.strain}, with about 9+ points.`;
  }
  if (suit && suit === overcall.strain) {
    if (isGame(call)) return `Raises partner's overcall to game in ${suit}: to play.`;
    return jump > 0
      ? `Jump raise of partner's overcall: four or more ${suit} and a weak hand, to crowd the bidding.`
      : `Raises partner's overcall: at least three-card ${suit.slice(0, -1)} support and about ${theirs.at(-1)!.level >= 3 ? "5–14" : "4–10"} points.`;
  }
  if (!suit) return isGame(call)
    ? "3NT: to play, with their suit well stopped."
    : `Notrump opposite partner's overcall: ${call.level === 1 ? "8–11" : "12–14"} points with a stopper in their suit.`;
  return isGame(call) ? `Bids game in ${suit}: to play.` : `New suit opposite partner's overcall: ${jump > 0 || theirs.at(-1)!.index > overcall.index ? `four or more ${suit}` : `a good suit of five or more ${suit}`}. Not forcing.`;
}

/**
 * The Expert's conventions once opener has limited the hand in notrump: Smolen after Stayman finds no major, and
 * checkback after 1m–1M–1NT, with opener's answers.
 */
function explainCheckback(view: AuctionView, call: Contract): string | undefined {
  const { ours, partner, style } = view;
  const named = ours.map((bid) => label(bid)).join(" ");
  if (ours[0]!.seat === partner && /^1NT 2♣ 2♦$/.test(named) && call.level === 3 && isMajor(call.strain)) {
    const longer = call.strain === "hearts" ? "spades" : "hearts";
    return `Smolen: four ${call.strain} and five or more ${longer}, with 10+ points. Partner chooses the game.`;
  }
  const ask = /^1♣/.test(named) && style === "2/1" ? "2♦" : "2♣";
  if (!/^1[♣♦] 1[♥♠] 1NT( 2[♣♦])?$/.test(named)) return undefined;
  const major = ours[1]!.strain;
  if (ours.length === 3) return label(call) === ask
    ? `Checkback: artificial, with 10+ points. It asks opener for three-card ${major.slice(0, -1)} support or four cards in the other major.${forcingText[view.forcing]}`
    : undefined;
  if (label(ours[3]!) !== ask || call.level !== 2) return undefined;
  if (call.strain === major) return `Answers checkback: three-card ${major.slice(0, -1)} support.`;
  if (isMajor(call.strain)) return `Answers checkback: four ${call.strain}, without three ${major}.`;
  return "Answers checkback: neither three-card support nor four cards in the other major.";
}

function explainLaterBid(view: AuctionView, call: Contract): string {
  const { ours, theirs, me, partner, prior } = view;
  const mine = ours.filter(({ seat }) => seat === me);
  const partners = ours.filter(({ seat }) => seat === partner);
  const theirSuits = new Set(theirs.map(({ strain }) => strain));
  const ourSuits = new Set(ours.map(({ strain }) => strain).filter(isSuit));
  const jump = call.level - cheapestLevel(call.strain, view.bids.at(-1));
  const suit = isSuit(call.strain) ? call.strain : undefined;
  const openedOneOfASuit = ours[0]!.seat === me && ours[0]!.level === 1 && isSuit(ours[0]!.strain) && !view.bids.some(({ index }) => index < ours[0]!.index);
  const openersRebid = openedOneOfASuit && mine.length === 1 && partners.length === 1;
  const uncontested = !theirs.length && prior.every(({ bid }) => bid !== "double");

  if (call.level >= 6) return `${call.level === 6 ? "Small slam" : "Grand slam"} in ${suit ?? "notrump"}: to play.`;
  const myOpening = ours[0]!.seat === me && !view.bids.some(({ index }) => index < ours[0]!.index) ? ours[0]! : undefined;
  const reply = partners.length === 1 && mine.length === 1 ? partners[0]! : undefined;
  if (myOpening && mine.length === 1 && myOpening.level === 2 && myOpening.strain === "clubs" && !isGame(call)) {
    return suit ? `The strong hand's real suit: five or more ${suit}. Forcing.` : "22–24 points and a balanced hand.";
  }
  if (myOpening && reply && uncontested && myOpening.level === 2 && isSuit(myOpening.strain) && myOpening.strain !== "clubs" && reply.level === 2 && reply.strain === "notrump" && call.level === 3) {
    if (suit === myOpening.strain) return "A minimum weak two, with no extra feature to show.";
    return suit ? `A maximum weak two with a feature (an ace or king) in ${suit}.` : "A maximum weak two with no feature in a side suit.";
  }
  if (myOpening && reply && uncontested && myOpening.level === 1 && isMajor(myOpening.strain) && reply.level === 2 && reply.strain === "notrump" &&
    !prior.slice(0, myOpening.index).some(({ seat, bid }) => seat === partner && bid === "pass")) {
    const major = myOpening.strain;
    if (call.level === 3 && suit === major) return `Answers Jacoby 2NT: 18+ points and no short suit. Suggests a slam in ${major}.`;
    if (call.level === 3 && !suit) return "Answers Jacoby 2NT: 15–17 points and no short suit.";
    if (call.level === 4 && suit === major) return "Answers Jacoby 2NT: a minimum opening with no short suit. To play.";
    if (call.level === 3 && suit) return `Answers Jacoby 2NT: a singleton or void in ${suit}.`;
  }
  if (myOpening && mine.length === 1 && suit && suit !== myOpening.strain && myOpening.level === 2 && uncontested && !partners.some(({ strain }) => strain === suit)) {
    return `Shows a feature in ${suit} (an ace or king) alongside the weak two, not a long suit.`;
  }
  const checkback = view.expert && uncontested ? explainCheckback(view, call) : undefined;
  if (checkback) return checkback;
  const partnerOpenedTwoClubs = ours[0]!.seat === partner && ours[0]!.level === 2 && ours[0]!.strain === "clubs" && !view.bids.some(({ index }) => index < ours[0]!.index);
  if (partnerOpenedTwoClubs && uncontested && mine.length === 1 && mine[0]!.level === 2 && mine[0]!.strain === "diamonds" && !suit && call.level === 2) {
    return "A weak hand with no fit and no suit worth showing. The auction is still forcing.";
  }
  if (view.expert && myOpening && reply && uncontested && myOpening.level === 1 && isMajor(myOpening.strain) && reply.level === 2 && reply.strain === "clubs" && call.level === 2 &&
    myOpening.index >= 2 && prior.slice(0, myOpening.index).some(({ seat }) => seat === partner)) {
    if (suit === "diamonds") return "Answers Drury: a sound, full-strength opening. Artificial, saying nothing about diamonds.";
    if (suit === myOpening.strain) return "Answers Drury: a minimum or light opening, wanting to stop here.";
  }
  if (view.expert && reply && ours[0]!.seat === me && ours[0]!.level === 1 && ours[0]!.strain === "notrump" && reply.level === 2 && reply.strain === "notrump" && theirs.length && call.level === 3 && suit === "clubs") {
    return "Completes the Lebensohl relay, as partner asked. It says nothing about clubs.";
  }
  if (!suit) {
    if (openersRebid && uncontested && call.level === 1) return "1NT rebid: 12–14 points and a balanced hand, too weak to have opened 1NT.";
    if (openersRebid && uncontested && call.level === 2) return jump > 0
      ? "Jump to 2NT: 18–19 points and a balanced hand, too strong to have opened 1NT."
      : "2NT rebid: a balanced hand with stoppers in the unbid suits.";
    if (call.level === 3) return "3NT: to play. Shows the unbid suits are stopped and no better fit has been found.";
    if (call.level >= 4) return "Bid to play in notrump.";
    return `${label(call)}: a balanced hand with stoppers in the unbid suits${call.level === 2 ? ". Invites game" : ""}.`;
  }
  if (theirSuits.has(suit) && !ourSuits.has(suit)) return "Cue bid of their suit: forcing. It shows strength or asks partner for a stopper, and is not an offer to play there.";
  if (partners.some(({ strain }) => strain === suit)) {
    if (isGame(call)) return `Game in partner's ${suit}: to play.`;
    // Going back to a suit partner has bid along with another call is often only a preference.
    if (partners.length > 1 && (partners.at(-1)!.strain !== suit || partners.filter(({ strain }) => strain === suit).length > 1)) return jump > 0
      ? `Jumps back to partner's ${suit}: extra values, sometimes with only two cards. Invites game.`
      : `Goes back to partner's ${suit}: a preference, sometimes with only two cards.`;
    return jump > 0
      ? `Jump raise of partner's ${suit}: a fit with extra values. Invites game.`
      : `Raises partner's ${suit}: a fit${mine.some(({ strain }) => strain === suit) ? "" : `, usually four-card support`}.`;
  }
  if (mine.some(({ strain }) => strain === suit)) {
    if (isGame(call)) return `Game in ${suit}: a long, self-sufficient suit. To play.`;
    if (jump > 0 && view.forcing === "game" && partners.at(-1)!.strain === "notrump") return `Jump to three of the major over 1NT: exactly five ${suit} and ${view.passedHand ? "11" : "11+"} points.${forcingText.game} Opener chooses 4${suit === "hearts" ? "♥" : "♠"} with three-card support, otherwise 3NT.`;
    return jump > 0
      ? `Jump rebid of ${suit}: six or more cards and extra values. Invites game.`
      : `Rebids ${suit}: nothing new to show, often with extra length in the suit.`;
  }
  if (isGame(call)) return `Bids game in ${suit}: to play.`;
  if (uncontested && ourSuits.size === 3 && view.artificial) return "Fourth suit: artificial and forcing. It asks partner to say more about their hand and need not show the suit.";
  const opened = ours[0]!;
  if (openersRebid && uncontested && call.level === 2 && jump === 0 && partners[0]!.level === 1 && strainOrder.indexOf(suit) > strainOrder.indexOf(opened.strain)) {
    return `Reverse: 16+ points with four or more ${suit} and longer ${opened.strain}.${forcingText[view.forcing]}`;
  }
  return jump > 0
    ? `Jump in a new suit: four or more ${suit} and a strong hand.${forcingText[view.forcing]}`
    : `New suit: ${openersRebid && uncontested && partners[0]!.strain === "notrump" && !isMajor(suit) ? suit === "clubs" && view.style === "2/1" ? "usually three" : "three" : "four"} or more ${suit}.${forcingText[view.forcing]}`;
}

function legalCards(context: PlayContext): readonly Card[] {
  const ledSuit = context.ledSuit ?? context.currentTrick[0]?.card.suit;
  const following = ledSuit ? context.hand.filter((card) => card.suit === ledSuit) : [];
  return following.length ? following : context.hand;
}

function beats(card: Card, current: Card, ledSuit: Suit, trump?: Suit): boolean {
  if ((card.suit === trump) !== (current.suit === trump)) return card.suit === trump;
  if (card.suit === current.suit) return rankValue(card.rank) > rankValue(current.rank);
  return card.suit === ledSuit && current.suit !== ledSuit;
}

function trickLeader(context: PlayContext, ledSuit: Suit) {
  return context.currentTrick.reduce((best, play) => beats(play.card, best.card, ledSuit, context.trump) ? play : best);
}

const lowestOf = (cards: readonly Card[]): Card => [...cards].sort((a, b) => rankValue(a.rank) - rankValue(b.rank) || a.suit.localeCompare(b.suit))[0]!;

/** Why `card` is a sensible play in this position, in one line. */
export function explainPlay(context: PlayContext, card: Card): string {
  const legal = legalCards(context);
  const ledSuit = context.ledSuit ?? context.currentTrick[0]?.card.suit;
  const suitCards = context.hand.filter((other) => other.suit === card.suit);
  const holds = (rank: number) => suitCards.some((other) => rankValue(other.rank) === rank);
  const value = rankValue(card.rank);
  const isHonor = value >= rankValue("J");

  if (!ledSuit || !context.currentTrick.length) {
    if (context.hand.length === 1) return "Your last card.";
    if (card.rank === "A" && card.suit === context.trump) return "Lead the ace of trumps to draw opposing trumps.";
    if (suitCards.length === 1 && context.hand.length === 13 && card.suit !== context.trump) return "Lead your singleton" +
      (context.trump && context.hand.some(c => c.suit === context.trump) ? " for a chance to ruff a return." : ".");
    if (isHonor && holds(value - 1)) return "Lead the top of touching honours: it sets up the cards below it.";
    if (card.rank === "A" && context.trump && card.suit !== context.trump) return "Lead the ace: against a suit contract, don't lead a low card away from an ace.";
    const fourth = [...suitCards].sort((a, b) => rankValue(b.rank) - rankValue(a.rank))[3];
    if (fourth && cardId(fourth) === cardId(card)) {
      const longest = context.hand.every(c => context.hand.filter(other => other.suit === c.suit).length <= suitCards.length);
      return longest ? "Lead the fourth-highest card of your longest suit." : "Lead fourth-highest in this suit.";
    }
    if (isHonor) return "Lead an honour in this suit.";
    return "Lead a low card and keep your high cards for later.";
  }
  if (legal.length === 1) return card.suit === ledSuit ? `Your only ${ledSuit.slice(0, -1)}: you must follow suit.` : "Your last card.";

  const leader = trickLeader(context, ledSuit);
  const partnerWinning = leader.seat === partnerOf(context.seat);
  const wins = beats(card, leader.card, ledSuit, context.trump);
  const lowest = cardId(lowestOf(legal)) === cardId(card);
  if (card.suit !== ledSuit) {
    if (card.suit === context.trump) return wins && !partnerWinning ? `You have no ${ledSuit}: ruff to win the trick.` : `You have no ${ledSuit}, and only trumps left to play.`;
    return partnerWinning ? `You have no ${ledSuit} and partner is winning: throw a low card you don't need.` : `You have no ${ledSuit} and can't win the trick: throw a low card you don't need.`;
  }
  if (partnerWinning && lowest) return "Partner is already winning the trick, so play low.";
  if (wins && context.currentTrick.length === 2) {
    return "Third hand high: play high to make it harder for the last player to win.";
  }
  if (partnerWinning) return "Partner is winning, so you can let partner take the trick.";
  if (wins) {
    const lead = context.currentTrick[0]!.card;
    if (context.currentTrick.length === 1 && rankValue(lead.rank) >= rankValue("J")) return "Cover an honour with an honour.";
    return context.currentTrick.length === 3 ? "Last to play: win the trick with the cheapest card that does it." : "Win the trick with the cheapest card that beats what has been played.";
  }
  if (context.currentTrick.length === 1) return "Second hand plays low: keep your high cards over the next player's.";
  return "You can't win this trick, so play your lowest card.";
}

/** What a bid hint needs to follow Expert's simulated bidding (the `sim` engine) instead of its rules. */
export type SimulatedBidding = Readonly<{ /** Without a solver, the `sim` engine's rules. */ doubleDummy?: DoubleDummySolver; vulnerability?: Vulnerability }> & Pick<BotServices, "contested" | "simBid">;

const callLabel = (bid: Bid): string => {
  const contract = parse(bid);
  return contract ? label(contract) : `${bid[0]!.toUpperCase()}${bid.slice(1)}`;
};

const gained = (gain: number): string => {
  const imps = Math.max(1, Math.round(gain));
  return `about +${imps} IMP${imps === 1 ? "" : "s"} a board`;
};

/** What the simulation found about a call, as a sentence to follow its meaning; empty when it adds nothing. */
function simulationReason({ bid, contested, game }: BidDecision): string {
  if (contested) {
    const { over, layouts, choice } = contested;
    if (choice?.call !== bid) return `No other call tried does clearly better on ${layouts} likely layouts.`;
    return `Beats ${callLabel(over)} on ${choice.better} of ${layouts} likely layouts (${gained(choice.gain)}).`;
  }
  if (!game) return "";
  const { over, worthwhile, best: { call, gain, makes, layouts } } = game;
  // A game or slam that was never close is not worth a mention.
  if (!worthwhile && makes * 5 < layouts) return "";
  const subject = call === bid ? "Makes" : `${callLabel(call)} makes`;
  const verdict = worthwhile ? ` (${gained(gain)} over ${callLabel(over)})` : ", too few to bid it";
  return `${subject} on ${makes} of ${layouts} likely layouts${verdict}.`;
}

/**
 * The call the Expert bot would make with this hand, and what that call means. With `simulated`, it is the `sim`
 * Expert's call, and where that bot simulates, the reason adds how the call did on likely layouts of the other hands.
 */
export async function suggestBid(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: HintStyle = "SAYC", partnerSkill: SkillLevel = "expert", keyCards = false, simulated?: SimulatedBidding): Promise<BidHint> {
  const { vulnerability, ...services } = simulated ?? {};
  const bot = createBot({ skill: "expert", partnerSkill, biddingStyle: style, keyCards, ...(simulated ? { engine: "sim" } : {}) }, services);
  const decision = await bot.decideBid(hand, auction, seat, vulnerability);
  const { bid } = decision;
  const meaning = explainBid([...auction, { seat, bid }], auction.length, style, "expert", partnerSkill, keyCards);
  return { bid, reason: [meaning, simulationReason(decision)].filter(Boolean).join(" ") };
}

/** What a play hint needs to follow Expert's simulated card play (the `sim` engine) instead of its rules. */
export type SimulatedPlay = Readonly<{ /** Without a solver, cards are not sampled. */ doubleDummy?: DoubleDummySolver; style: "SAYC" | "2/1"; pimc?: PimcOptions;
  /** As the bot's own services: see `BotServices`. */ endgame?: EndgameOptions; lead?: false }>;

const LEAD_REASONS: Readonly<Record<LeadChoice["why"], (suit: string) => string>> = {
  directed: (suit) => `Lead ${suit}: partner's double of an artificial bid asked for this suit.`,
  partner: (suit) => `Lead partner's suit, ${suit}.`,
  sequence: (suit) => `Lead from your ${suit} sequence: it sets up tricks without giving one away.`,
  long: (suit) => `Lead your long suit, ${suit}, to set up tricks in it; the auction doesn't point anywhere better.`,
  singleton: (suit) => `Lead your singleton ${suit.replace(/s$/, "")} for a chance to ruff partner's return.`,
  trump: () => "Lead a trump to cut down declarer's ruffs: the auction suggests dummy is short somewhere.",
  safe: (suit) => `Lead ${suit}, the safest suit: it is the least likely to give declarer a trick.`
};

/** How a card did on the layouts the bot solved, as a hint reason. */
function layoutReason(context: PlayContext, choice: Readonly<{ layouts: number; makes: number; tricks: number }>, kind: "likely" | "possible"): string {
  const declaring = !!context.declarer && SEATS.indexOf(context.seat) % 2 === SEATS.indexOf(context.declarer) % 2;
  const goal = declaring ? "makes" : "beats";
  const layouts = `${choice.layouts} ${kind} layout${choice.layouts === 1 ? "" : "s"}`;
  if (choice.makes > 0) return `${declaring ? "Makes" : "Beats"} the contract on ${choice.makes} of ${layouts} of the unseen cards.`;
  const tricks = Math.round(choice.tricks * 10) / 10;
  return `Takes the most tricks (${tricks} on average) across ${layouts} of the unseen cards; none of them ${goal} the contract.`;
}

/**
 * The Expert hint for a card. With `simulated`, it follows the `sim` engine: the auction-reading opening lead, then the
 * card that does best on layouts of the unseen cards that fit the auction and play, with how often it makes (or
 * beats) the contract. It still uses only what the player can see.
 */
export async function suggestPlay(context: PlayContext, simulated?: SimulatedPlay): Promise<PlayHint> {
  const rules = await rulesPlay(context);
  if (!simulated) return rules;
  const lead = simulated.lead === false ? undefined : leadChoice(context, simulated.style);
  if (lead) return { card: lead.card, reason: LEAD_REASONS[lead.why](lead.suit) };
  const endgame = endgameChoice(context, rules.card, simulated.endgame);
  if (endgame) {
    const reason = layoutReason(context, endgame, "possible");
    return { card: endgame.card, reason: cardId(endgame.card) === cardId(rules.card) ? `${rules.reason} ${reason}` : reason };
  }
  if (!simulated.doubleDummy) return rules;
  const sampled = await pimcChoice(context, simulated.doubleDummy, rules.card, simulated.style, simulated.pimc);
  if (!sampled) return rules;
  const reason = layoutReason(context, sampled, "likely");
  return { card: sampled.card, reason: sampled.overrides ? reason : `${rules.reason} ${reason}` };
}

/** The rules Expert's card and its reason. */
async function rulesPlay(context: PlayContext): Promise<PlayHint> {
  const ledSuit = context.ledSuit ?? context.currentTrick[0]?.card.suit;
  let card = await createBot({ skill: "expert", biddingStyle: "SAYC" }).chooseCard(context);
  if (ledSuit && context.currentTrick.length && card.suit !== ledSuit && card.suit === context.trump) {
    // Out of the suit led: don't spend a trump that isn't needed to win the trick.
    const leader = trickLeader(context, ledSuit);
    const needed = leader.seat !== partnerOf(context.seat) && beats(card, leader.card, ledSuit, context.trump);
    const sideCards = context.hand.filter((other) => other.suit !== context.trump);
    if (!needed && sideCards.length) card = lowestOf(sideCards);
  }
  return { card, reason: explainPlay(context, card) };
}
