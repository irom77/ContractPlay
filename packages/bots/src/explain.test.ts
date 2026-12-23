import { SEATS, SUITS, applyAction, createDeck, createGameState, deal, shuffle, type Bid, type PublicBid } from "@contractplay/core";
import { describe, expect, it } from "vitest";
import { explainBid, highCardPoints, suggestBid } from "./hints.js";
import { meaningOf } from "./meaning.js";
import { createBot } from "./player.js";
import { seededRandom } from "./random.js";

const strain: Readonly<Record<string, string>> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades", N: "notrump" };
const calls = (text: string): PublicBid[] => text.split(" ").map((token, index) => ({
  seat: SEATS[index % 4]!, bid: (token === "P" ? "pass" : token === "X" ? "double" : `${token[0]}${strain[token[1]!]}`) as Bid
}));
const explain = (text: string, style: "SAYC" | "2/1" = "SAYC"): string => {
  const auction = calls(text);
  return explainBid(auction, auction.length - 1, style);
};

describe("explanations and the bots' own hands", () => {
  /** The points an explanation claims; undefined when it gives none, or only the usual ones. */
  const claimedPoints = (text: string): readonly [number, number] | undefined => {
    const range = /(?<!opposite )(\d+)–(\d+) points/.exec(text);
    // An opening may say how light it can be.
    const light = /may open on (\d+)/.exec(text);
    if (range) return [Number(light?.[1] ?? range[1]), Number(range[2])];
    const least = /usually|of any shape|a balanced hand with 22/.test(text) ? undefined : /(\d+)\+ points/.exec(text);
    if (least) return [Number(least[1]), 40];
    const most = /[Uu]p to (\d+) points/.exec(text);
    return most ? [0, Number(most[1])] : undefined;
  };
  const numbers: Readonly<Record<string, number>> = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
  /** The suit lengths an explanation promises outright. */
  const claimedLengths = (text: string): (readonly [suit: string, least: number])[] => /possibly|but not|without|agreed|usually/.test(text) ? []
    : [...text.matchAll(/(three|four|five|six|seven|eight)(?: or more|-card)? (club|diamond|heart|spade)s?/g)].map((match) => [`${match[2]}s`, numbers[match[1]!]!] as const);

  it.each([["expert", "SAYC"], ["expert", "2/1"], ["beginner", "SAYC"]] as const)("agree for %s bots playing %s", async (skill, style) => {
    const bot = createBot({ skill, biddingStyle: style, engine: skill === "expert" ? "sim" : "rules" });
    const random = seededRandom(20261222);
    const count = { points: 0, pointsWrong: 0, lengths: 0, lengthsWrong: 0, forcing: 0, forcingPassed: 0 };
    for (let board = 0; board < 400; board += 1) {
      let state = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: SEATS[board % 4]!, vulnerability: "None" });
      const texts: string[] = [];
      while (state.phase === "auction") {
        const seat = state.currentActor, hand = state.hands[seat];
        const bid = await bot.chooseBid(hand, state.auction, seat);
        const result = applyAction(state, { type: "bid", seat, bid });
        if (!result.ok) throw new Error(result.error.message);
        state = result.state;
        const at = state.auction.length - 1;
        const text = explainBid(state.auction, at, style, skill, skill, skill === "expert");
        texts.push(text);
        const partners = state.auction[at - 2];
        if (partners && partners.bid !== "pass" && state.auction[at - 1]!.bid === "pass" && /[Ff]orcing/.test(texts[at - 2]!.replace("Not forcing", ""))) {
          count.forcing += 1;
          if (bid === "pass") count.forcingPassed += 1;
        }
        if (bid === "pass") continue;
        const points = claimedPoints(text), held = highCardPoints(hand);
        if (points) { count.points += 1; if (held < points[0] || held > points[1]) count.pointsWrong += 1; }
        const lengths = claimedLengths(text);
        if (lengths.length) {
          count.lengths += 1;
          if (lengths.some(([suit, least]) => hand.filter((card) => card.suit === SUITS.find((name) => name === suit)).length < least)) count.lengthsWrong += 1;
        }
      }
    }
    expect(count.points).toBeGreaterThan(400);
    expect(count.forcing).toBeGreaterThan(50);
    expect(count.pointsWrong / count.points).toBeLessThan(0.02);
    expect(count.lengthsWrong / count.lengths).toBeLessThan(0.01);
    expect(count.forcingPassed / count.forcing).toBeLessThan(0.02);
  });
});

describe("explanations from the declared meanings", () => {
  it("calls a new suit forcing only when partner may not pass it", () => {
    expect(explain("1H P 1S")).toContain("Forcing for one round");
    expect(explain("1C 1S 2D")).toContain("Forcing for one round");
    expect(explain("2H P 2S")).toContain("Forcing for one round");
    // A passed hand's new suit, and one over a takeout double.
    expect(explain("P P 1H P 1S")).not.toMatch(/[Ff]orcing/);
    expect(explain("1D X 1H")).not.toMatch(/[Ff]orcing/);
  });

  it("gives the most points a limited hand can hold", () => {
    expect(explain("P P 1H P 1S")).toContain("6–11 points");
    expect(explain("1H P 1S P 2H")).toContain("Up to 16 points");
    expect(explain("1H P 1S")).toContain("6+ points");
  });

  it("reads the answers to a double by who doubled, and when", () => {
    expect(explain("1D 1H P P X P 2C")).toContain("Answers the reopening double");
    expect(explain("1D 1H P P X P 2D")).toContain("prefers partner's diamonds");
    expect(explain("1C X P 1D P 1S")).toContain("usually 17+ points");
    expect(explain("1C X P 1S P 2S")).toContain("Raises partner's answer to the double");
    expect(explain("1C 1D 2D 3D")).toContain("Raises partner's overcall");
  });

  it("names Smolen, checkback, Texas over 2NT and a weak two's feature", () => {
    expect(explain("1N P 2C P 2D P 3S")).toContain("Smolen: four spades and five or more hearts");
    expect(explain("1C P 1H P 1N P 2C")).toContain("Checkback: artificial");
    expect(explain("1C P 1H P 1N P 2C P 2H")).toContain("three-card heart support");
    expect(explain("1C P 1H P 1N P 2D", "2/1")).toContain("Checkback: artificial");
    expect(explain("1C P 1H P 1N P 2C", "2/1")).not.toContain("Checkback");
    expect(explain("2N P 4D")).toContain("Texas transfer: six or more hearts");
    expect(explain("2H P 3D P 3S")).toContain("feature in spades");
  });

  it("knows where Stayman and transfers are on over a contested 1NT", () => {
    expect(explain("1N X 2D")).toContain("Jacoby transfer: five or more hearts");
    expect(explain("1D 1N P 2C")).toContain("Stayman");
    expect(explain("1D 1N P 2H")).toContain("five or more hearts");
    expect(explain("1D P P 1N P 2H")).toContain("Jacoby transfer: five or more spades");
    expect(explain("1D P P 1N P 2H P 2S")).toContain("Completes the transfer to spades");
    for (const text of ["1N X 2D", "1D 1N P 2C", "1D P P 1N P 2H", "1C P 1H P 1N P 2C"]) {
      const auction = calls(text);
      expect(meaningOf(auction, auction.length - 1, "SAYC"), text).toMatchObject({ artificial: true, forcing: "oneRound" });
    }
  });
});

describe("explanations of the calls hints recommend", () => {
  it.each(["beginner", "intermediate", "advanced", "expert"] as const)("fit a person's hand, and match what clicking the call shows, with a %s partner", async (partnerSkill) => {
    const bot = createBot({ skill: partnerSkill, biddingStyle: "SAYC" });
    const random = seededRandom(20261223);
    let checked = 0, wrong = 0;
    for (let board = 0; board < 400; board += 1) {
      let state = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: SEATS[board % 4]!, vulnerability: "None" });
      while (state.phase === "auction") {
        const seat = state.currentActor, hand = state.hands[seat];
        const hint = seat === "south" ? await suggestBid(hand, state.auction, seat, "SAYC", partnerSkill, false, {}) : undefined;
        const result = applyAction(state, { type: "bid", seat, bid: hint?.bid ?? await bot.chooseBid(hand, state.auction, seat) });
        if (!result.ok) throw new Error(result.error.message);
        state = result.state;
        if (!hint) continue;
        expect(hint.reason).toBe(explainBid(state.auction, state.auction.length - 1, "SAYC", "expert", partnerSkill));
        const range = /(?<!opposite )(\d+)–(\d+) points/.exec(hint.reason);
        if (!range) continue;
        const least = Number(/may open on (\d+)/.exec(hint.reason)?.[1] ?? range[1]), held = highCardPoints(hand);
        checked += 1;
        if (held < least || held > Number(range[2])) wrong += 1;
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(wrong / checked).toBeLessThan(0.02);
  });

  it.each(["SAYC", "2/1"] as const)("agree between two people who both follow their hints, playing %s", async (style) => {
    // As at an online table: two people count as Expert and play plain Blackwood.
    const random = seededRandom(4242);
    const aces: Readonly<Record<string, number>> = { no: 0, one: 1, two: 2, three: 3 };
    let answers = 0;
    for (let board = 0; board < 3000; board += 1) {
      let state = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: SEATS[board % 4]!, vulnerability: "None" });
      while (state.phase === "auction") {
        const seat = state.currentActor, hand = state.hands[seat];
        const hint = await suggestBid(hand, state.auction, seat, style, "expert", false, {});
        const result = applyAction(state, { type: "bid", seat, bid: hint.bid });
        if (!result.ok) throw new Error(result.error.message);
        state = result.state;
        const at = state.auction.length - 1;
        // What partner reads when clicking the call.
        const text = explainBid(state.auction, at, style, "expert", "expert", false);
        expect(text).toBe(hint.reason);
        expect(text).not.toMatch(/[Kk]ey.card/);
        const answer = /^Answers (?:Blackwood|Gerber): (no|one|two|three)/.exec(text);
        if (answer) { answers += 1; expect(hand.filter(({ rank }) => rank === "A").length % 4).toBe(aces[answer[1]!]); }
        if (hint.bid === "pass" && at >= 2 && state.auction[at - 1]!.bid === "pass") {
          expect(explainBid(state.auction, at - 2, style, "expert", "expert", false)).not.toMatch(/must (respond|bid again)/);
        }
      }
    }
    expect(answers).toBeGreaterThan(0);
  });

  it("does not say opener must bid over a forcing 1NT, since a light opening passes", () => {
    expect(explain("1S P 1N", "2/1")).toContain("except with a light opening");
  });

  it("explains three of responder's major over opener's 1NT as the bots play it", () => {
    for (const text of ["1H P 1S P 1N P 3S", "1C P 1S P 1N P 3S", "P P 1H P 1S P 1N P 3S"]) {
      expect(explain(text), text).toMatch(/exactly five spades and 11.*points.*Forcing to game/);
      const auction = calls(text);
      expect(meaningOf(auction, auction.length - 1, "SAYC"), text).toMatchObject({ artificial: false, forcing: "game" });
    }
    expect(explain("1C P 1H P 1N P 3H")).toContain("exactly five hearts");
    // Opener's own jump rebid still invites.
    expect(explain("1H P 1S P 3H")).toContain("six or more cards");
  });

  it("allows for a two-card club suit after a forcing 1NT", () => {
    expect(explain("1H P 1N P 2C", "2/1")).toContain("usually three or more clubs");
    expect(explain("1H P 1N P 2C")).toContain("New suit: three or more clubs");
  });

  it("calls a raise after a Michaels cue bid a raise, not a cue bid", () => {
    expect(explain("1H 2H 3H")).toMatch(/^Raise: .*three-card heart support/);
    expect(explain("1S 2S 4S")).toContain("Raises to game in spades");
    // Bidding the suit only they bid is still a cue bid.
    expect(explain("1H 1S 2S")).toContain("Cue bid of their suit");
  });

  it("says when an Advanced or Expert player opens light, by seat", () => {
    expect(explain("1S")).toContain("may open on 11");
    expect(explain("P P 1S")).toContain("may open on 10–11");
    expect(explain("P P P 1S")).toContain("may open on 10–11");
    expect(explainBid(calls("1S"), 0, "SAYC", "advanced")).toContain("may open on 11");
    expect(explainBid(calls("1S"), 0, "SAYC", "intermediate")).not.toContain("may open");
    expect(explainBid(calls("1S"), 0, "SAYC", "beginner")).not.toContain("may open");
  });

  it("allows for a strong hand of any shape in a takeout double, and general strength in a penalty double", () => {
    expect(explain("1C X")).toContain("17+ points of any shape");
    expect(explain("P 1C X")).toContain("17+ points");
    expect(explain("P P P 1C X")).not.toContain("17+ points");
    expect(explain("4S X")).toMatch(/^Penalty double: .*general strength/);
    expect(explain("1D 2C X")).toContain("four cards in one or both majors");
  });

  it("does not promise a fit when going back to partner's suit", () => {
    expect(explain("1S P 1N P 2H P 2S")).toMatch(/^Goes back to partner's spades/);
    expect(explain("1H P 1S P 2S")).toContain("usually four-card support");
    expect(explain("1H P 1S P 2D P 3D")).toContain("usually four-card support");
  });

  it("gives the strength an overcall or a balancing bid can have", () => {
    expect(explain("1C 1S")).toContain("8–17 points");
    expect(explain("1S 2H")).toContain("10–17 points");
    expect(explain("1N 2H")).toContain("8–15 points");
    expect(explain("1N 2H 3D")).toContain("game values");
    expect(explain("1N P P 2H P P 3D")).not.toContain("game values");
  });

  it("allows more for a raise forced to the three level by a jump overcall", () => {
    expect(explain("1H 3C 3H")).toContain("5–13 points");
    expect(explain("1H 1S 2H")).toContain("5–9 points");
  });
});
