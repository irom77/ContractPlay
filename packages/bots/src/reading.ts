import { isGame, isMajor, isSuit, levelOf, rank, type Letter, type Style, type Token } from "./auction.js";

/** The forcing status of each call in the bots' system, for `meaning.ts` and the belief state (`belief.ts`). */

/** How far a call obliges partner to keep bidding. `oneRound`: partner must bid once more unless the next opponent
 * acts. `game`: neither partner may pass until game is reached unless an opponent acts. */
export type Forcing = "none" | "oneRound" | "game";

export type Reading = Readonly<{ forcing: Forcing; artificial: boolean }>;
export const natural = (forcing: Forcing = "none"): Reading => ({ forcing, artificial: false });
const artificial = (forcing: Forcing): Reading => ({ forcing, artificial: true });

/**
 * The trump suit the 4NT at `at` asks for key cards in, or undefined when it is not an ask (a quantitative raise of
 * notrump). Read from the public auction only, so both partners always agree: opener's major after Jacoby 2NT or a
 * splinter, and a weak two after the 2NT ask; else a suit both partners bid naturally, else the last natural suit of
 * the partner being asked, else the asker's own.
 */
export function askTrump(tokens: readonly Token[], at: number, style: Style): Letter | undefined {
  if (tokens[at] !== "4N") return undefined;
  const calls = tokens.map((token, index) => ({ token, index })).filter(({ token, index }) => index < at && index % 2 === at % 2 && token !== "P");
  const opening = tokens[0]!;
  const response = tokens[2];
  if (at % 2 === 0 && isSuit(opening[1]) && response && tokens[1] === "P") {
    const major = levelOf(opening) === 1 && isMajor(opening[1]);
    const splinter = isSuit(response[1]) && response[1] !== opening[1] && (response === "4C" || response === "4D" || (opening === "1H" && response === "3S"));
    if (major && (response === "2N" || splinter)) return opening[1];
    if (/^2[DHS]$/.test(opening) && response === "2N") return opening[1];
  }
  const partnersLast = calls.filter(({ token, index }) => rank(token) > 0 && index % 4 !== at % 4).at(-1);
  if (partnersLast?.token[1] === "N") return undefined;
  const theirs = new Set(tokens.filter((token, index) => index < at && index % 2 !== at % 2 && rank(token) > 0).map((token) => token[1]));
  const suits = (asker: boolean): Letter[] => calls
    .filter(({ token, index }) => (index % 4 === at % 4) === asker && rank(token) > 0 && !theirs.has(token[1]) && !readCall(tokens, index, style, false).artificial)
    .map(({ token }) => token[1]).filter((strain): strain is Letter => isSuit(strain));
  const asked = suits(true), replied = suits(false);
  // Responder's 4NT with no suit of its own over a notrump opening (after Stayman or a transfer) is quantitative.
  if (at % 4 === 2 && /^[12]N$/.test(opening) && asked.length === 0) return undefined;
  return [...asked].reverse().find((suit) => replied.includes(suit)) ?? replied.at(-1) ?? asked.at(-1);
}

/** Our side's key-card conversation: where 4NT asked, the trump suit, and our side's calls since, the reply first. */
export type KeyCardAsk = Readonly<{ at: number; trump: Letter; calls: readonly Token[] }>;

/**
 * The key-card ask still being answered by the side to act at `turn`, or undefined when there is none or the
 * opponents have bid over it. A double does not end it.
 */
export function keyCardAsk(tokens: readonly Token[], turn: number, style: Style): KeyCardAsk | undefined {
  let at = turn - 2;
  while (at >= 0 && tokens[at] !== "4N") at -= 2;
  if (at < 0) return undefined;
  if (tokens.slice(at, turn).some((token, offset) => offset % 2 === 1 && token !== "P" && token !== "X")) return undefined;
  const trump = askTrump(tokens, at, style);
  return trump && { at, trump, calls: tokens.slice(at + 2, turn).filter((_, offset) => offset % 2 === 0) };
}

/** The ask for the trump queen after a 5C or 5D reply: the cheapest suit bid that is not trumps. */
export function queenAsk(reply: Token, trump: Letter): Token | undefined {
  if (reply !== "5C" && reply !== "5D") return undefined;
  const next = reply === "5C" ? "D" : "H";
  return next !== trump ? `5${next}` : reply === "5C" ? "5H" : "5S";
}

/** What a call in a key-card conversation does. */
export type KeyCardStep = "reply" | "queenAsk" | "queenReply" | "kingAsk" | "kingReply" | "place";

export function keyCardStep({ trump, calls }: KeyCardAsk, token: Token): KeyCardStep {
  if (calls.length === 0) return /^5[CDHS]$/.test(token) ? "reply" : "place";
  const kingAskNow = token === "5N" && isMajor(trump) && calls.length % 2 === 1;
  if (calls.length === 1) return token === queenAsk(calls[0]!, trump) ? "queenAsk" : kingAskNow ? "kingAsk" : "place";
  const last = calls.at(-1)!;
  if (calls.length === 2 && last === queenAsk(calls[0]!, trump)) return "queenReply";
  if (last === "5N" && calls.length % 2 === 0 && isMajor(trump)) return /^6[CDHS]$/.test(token) ? "kingReply" : "place";
  return kingAskNow && calls.length === 3 && calls[1] !== "5N" ? "kingAsk" : "place";
}

/**
 * Whether the live call at `index` answers partner's direct 1NT overcall by naming the opened suit as a place to play:
 * two of the suit, or three clubs because two clubs is Stayman. It is the caller's own long suit, not a cue-bid.
 */
export function naturalOverOvercall(tokens: readonly Token[], index: number): boolean {
  const opened = /^1([CDHS])$/.exec(tokens[0] ?? "")?.[1];
  return !!opened && index === 3 && tokens[1] === "1N" && (tokens[2] === "P" || tokens[2] === "X") && tokens[3] === (opened === "C" ? "3C" : `2${opened}`);
}

/**
 * The forcing status of the live call at `index` of `tokens` (the auction from the opening on, with every seat's
 * passes filled in). `passedHand` says whether the caller passed before the opening.
 */
export function readCall(tokens: readonly Token[], index: number, style: Style, passedHand: boolean): Reading {
  const token = tokens[index]!;
  if (token === "P") return natural();
  const before = tokens.slice(0, index);
  const own = before.filter((other, at) => at % 4 === index % 4 && other !== "P");
  const partners = before.filter((other, at) => at % 4 === (index + 2) % 4 && other !== "P");
  const opponents = before.filter((other, at) => at % 2 !== index % 2 && other !== "P");
  const theirSuits = new Set(opponents.filter((other) => rank(other) > 0 && isSuit(other[1])).map((other) => other[1]!));
  const floor = [...before].reverse().find((other) => rank(other) > 0);
  const strain = rank(token) > 0 ? token[1]! : undefined;
  const level = rank(token) > 0 ? levelOf(token) : 0;
  let cheapest = 1;
  if (strain) while (rank(`${cheapest}${strain}`) <= rank(floor)) cheapest += 1;
  const jump = strain ? level - cheapest : 0;
  const opening = tokens[0]!;
  const openedSuit = isSuit(opening[1]) && levelOf(opening) === 1 ? opening[1] : undefined;
  const rho = before.at(-1);
  const ourSuits = new Set([...own, ...partners].filter((other) => rank(other) > 0 && isSuit(other[1])).map((other) => other[1]!));

  // Key-card asks and their answers.
  if (token === "4N" && askTrump(tokens, index, style)) return artificial("oneRound");
  const ask = keyCardAsk(tokens, index, style);
  if (ask && rank(token) > 0) {
    const step = keyCardStep(ask, token);
    if (step === "queenAsk" || step === "kingAsk") return artificial("oneRound");
    return step === "place" ? natural() : artificial("none");
  }

  if (index === 0) return token === "2C" ? artificial("oneRound") : natural();

  // Responder's first call.
  if (index % 4 === 2 && own.length === 0 && partners.length === 1) {
    if (token === "X" || token === "R") return token === "X" && opponents.length > 0 && openedSuit && levelOf(floor!) <= 3 ? natural("oneRound") : natural();
    if (opening === "2C") return token === "2D" ? artificial("none") : natural("game");
    if (((opening === "1N" || opening === "2N") && rho === "P") || (opening === "1N" && rho === "X")) {
      const up = levelOf(opening) + 1;
      if (token === `${up}C`) return artificial("oneRound");
      if (token === `${up}D` || token === `${up}H`) return artificial("oneRound");
      return natural();
    }
    if (/^2[DHS]$/.test(opening) && token === "2N" && rho === "P") return artificial("oneRound");
    // A new suit over partner's preempt, or at the three level over an overcall of partner's 1NT.
    if (isSuit(strain) && !theirSuits.has(strain) && !isGame(token) && ((/^[23][CDHS]$/.test(opening) && strain !== opening[1] && rho === "P") ||
      (opening === "1N" && level === 3 && rank(rho) > 0))) return natural("oneRound");
    if (!openedSuit || !strain) return natural();
    if (isSuit(strain) && theirSuits.has(strain) && strain !== openedSuit) return artificial("oneRound");
    if (passedHand) return natural();
    if (rank(rho) > 0) return isSuit(strain) && strain !== openedSuit && jump === 0 && !isGame(token) ? natural("oneRound") : natural();
    if (rho !== "P") return natural();
    if (strain === "N") return level === 2 && isMajor(openedSuit) ? artificial("game") : natural();
    if (strain === openedSuit) return natural();
    if (jump >= 1) return natural("game");
    if (level === 2 && style === "2/1" && isMajor(openedSuit) && opponents.length === 0) return natural("game");
    return natural("oneRound");
  }

  // Opener completing a transfer or answering Stayman.
  if (index === 4 && (opening === "1N" || opening === "2N") && partners.length === 1 && (tokens[1] === "P" || (opening === "1N" && tokens[1] === "X")) && rho === "P") {
    const up = levelOf(opening) + 1;
    const response = partners[0]!;
    if (response === `${up}D` && token === `${up}H`) return artificial("none");
    if (response === `${up}H` && token === `${up}S`) return artificial("none");
    if (response === `${up}C` && token === `${up}D`) return artificial("none");
  }

  // Opener's rebid after partner's response.
  if (index === 4 && own.length === 1 && partners.length === 1 && rho === "P" && strain) {
    if (opening === "2C") return isSuit(strain) && !isGame(token) ? natural("oneRound") : natural();
    if (!openedSuit) return natural();
    const response = partners[0]!;
    if (rank(response) === 0 || response[1] === "N" || response[1] === openedSuit) return natural();
    if (isSuit(strain) && strain !== openedSuit && strain !== response[1] && jump >= 1) return natural("game");
    if (isSuit(strain) && strain !== openedSuit && strain !== response[1] && level === 2 && levelOf(response) === 1 && rank(`2${strain}`) > rank(`2${openedSuit}`)) return natural("oneRound");
    return natural();
  }

  // The defending side.
  if (index % 2 === 1) {
    // Over partner's 1NT overcall 2C is Stayman, and in the pass-out seat transfers are on as well.
    const overcall = opponents.length === 1 && rho === "P" && level === 2 ? [...own, ...partners] : [];
    const transfers = tokens[1] === "P" && tokens[2] === "P";
    if (openedSuit && overcall.length === 1 && partners[0] === "1N" && (token === "2C" || (transfers && (token === "2D" || token === "2H")))) return artificial("oneRound");
    if (openedSuit && overcall.length === 2 && own[0] === "1N" && ((partners[0] === "2C" && token === "2D") ||
      (transfers && ((partners[0] === "2D" && token === "2H") || (partners[0] === "2H" && token === "2S"))))) return artificial("none");
    if (own.length === 0 && partners.length >= 1 && isSuit(strain) && theirSuits.has(strain) && !ourSuits.has(strain) && rho === "P" && !naturalOverOvercall(tokens, index)) return artificial("oneRound");
  }
  // Three of responder's own major over opener's 1NT rebid: five cards and game values, for opener to choose the game.
  if (index % 4 === 2 && own.length === 1 && partners.length === 2 && partners[1] === "1N" && rho === "P" && openedSuit && opponents.length === 0 &&
    /^1[HS]$/.test(own[0]!) && token === `3${own[0]![1]}`) return natural("game");
  // A new suit by responder at the second turn, after a new-suit response: one round. Above the one level the
  // fourth suit is artificial.
  const response = own[0];
  if (index % 4 === 2 && own.length === 1 && rho === "P" && openedSuit && isSuit(strain) && opponents.length === 0 &&
    response && isSuit(response[1]) && response[1] !== openedSuit && !passedHand) {
    const named = new Set([...own, ...partners].filter((other) => rank(other) > 0 && isSuit(other[1])).map((other) => other[1]!));
    // The fourth suit, and a new minor after opener's 1NT rebid, ask opener to describe the hand further.
    const newMinor = partners.at(-1) === "1N" && (strain === "C" || strain === "D") && level === 2;
    // Checkback asks in a set minor, even the one opener bid.
    const checkback = newMinor && !isMajor(openedSuit) && isMajor(response[1]) && token === (style === "2/1" && openedSuit === "C" ? "2D" : "2C");
    if (checkback) return artificial("oneRound");
    if (!named.has(strain) && !isGame(token)) return named.size === 3 || newMinor ? artificial("oneRound") : natural("oneRound");
  }
  return natural();
}
