import { isGame, isMajor, isSuit, levelOf, rank, type Style, type Token } from "./auction.js";
import { isBlackwood } from "./inference.js";

/** The forcing status of each call in the bots' system, for `meaning.ts` and the belief state (`belief.ts`). */

/** How far a call obliges partner to keep bidding. `oneRound`: partner must bid once more unless the next opponent
 * acts. `game`: neither partner may pass until game is reached unless an opponent acts. */
export type Forcing = "none" | "oneRound" | "game";

export type Reading = Readonly<{ forcing: Forcing; artificial: boolean }>;
export const natural = (forcing: Forcing = "none"): Reading => ({ forcing, artificial: false });
const artificial = (forcing: Forcing): Reading => ({ forcing, artificial: true });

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

  // Ace and king asks, and their answers.
  if (token === "4N" && ourSuits.size > 0 && isBlackwood(own, partners)) return artificial("oneRound");
  if (token === "5N" && own.at(-1) === "4N" && isBlackwood(own.slice(0, -1), partners)) return artificial("oneRound");
  if (rho === "P" && partners.at(-1) === "4N" && /^5[CDHS]$/.test(token) && isBlackwood(partners.slice(0, -1), own)) return artificial("none");
  if (rho === "P" && partners.at(-1) === "5N" && partners.at(-2) === "4N" && /^6[CDHS]$/.test(token)) return artificial("none");

  if (index === 0) return token === "2C" ? artificial("oneRound") : natural();

  // Responder's first call.
  if (index % 4 === 2 && own.length === 0 && partners.length === 1) {
    if (token === "X" || token === "R") return token === "X" && opponents.length > 0 && openedSuit && levelOf(floor!) <= 3 ? natural("oneRound") : natural();
    if (opening === "2C") return token === "2D" ? artificial("none") : natural("game");
    if ((opening === "1N" || opening === "2N") && rho === "P") {
      const up = levelOf(opening) + 1;
      if (token === `${up}C`) return artificial("oneRound");
      if (token === `${up}D` || token === `${up}H`) return artificial("oneRound");
      return natural();
    }
    if (/^2[DHS]$/.test(opening) && token === "2N" && rho === "P") return artificial("oneRound");
    if (!openedSuit || !strain) return natural();
    if (isSuit(strain) && theirSuits.has(strain) && strain !== openedSuit) return artificial("oneRound");
    if (passedHand || rho !== "P") return natural();
    if (strain === "N") return level === 2 && isMajor(openedSuit) ? artificial("game") : natural();
    if (strain === openedSuit) return natural();
    if (jump >= 1) return natural("game");
    if (level === 2 && style === "2/1" && isMajor(openedSuit) && opponents.length === 0) return natural("game");
    return natural("oneRound");
  }

  // Opener completing a transfer or answering Stayman.
  if (index === 4 && (opening === "1N" || opening === "2N") && partners.length === 1 && tokens[1] === "P" && rho === "P") {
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
    if (own.length === 0 && partners.length >= 1 && isSuit(strain) && theirSuits.has(strain) && !ourSuits.has(strain) && rho === "P") return artificial("oneRound");
  }
  // A new suit by responder at the second turn, after a new-suit response: one round. Above the one level the
  // fourth suit is artificial.
  const response = own[0];
  if (index % 4 === 2 && own.length === 1 && rho === "P" && openedSuit && isSuit(strain) && opponents.length === 0 &&
    response && isSuit(response[1]) && response[1] !== openedSuit && !passedHand) {
    const named = new Set([...own, ...partners].filter((other) => rank(other) > 0 && isSuit(other[1])).map((other) => other[1]!));
    // The fourth suit, and a new minor after opener's 1NT rebid, ask opener to describe the hand further.
    const newMinor = partners.at(-1) === "1N" && (strain === "C" || strain === "D") && level === 2;
    if (!named.has(strain) && !isGame(token)) return named.size === 3 || newMinor ? artificial("oneRound") : natural("oneRound");
  }
  return natural();
}
