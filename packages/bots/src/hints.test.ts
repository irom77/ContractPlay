import { trialLead } from "./leadTrial.js";
import { applyAction, cardId, createDeck, createGameState, deal, SEATS, shuffle, type Bid, type DoubleDummySolver, type Hand, type PlayContext, type PublicBid, type Seat } from "@contractplay/core";
import { describe, expect, it } from "vitest";
import { explainBid, explainPlay, highCardPoints, suggestBid, suggestPlay } from "./hints.js";
import { createBot } from "./player.js";

const hand = (...cards: string[]): Hand => cards.map((value) => {
  const [suit, rank] = value.split(":") as [Hand[number]["suit"], Hand[number]["rank"]];
  return { suit, rank };
});

const holding = (shape: string) => hand(...shape.split(".").flatMap((cards, i) =>
  [...cards].map(rank => `${["spades", "hearts", "diamonds", "clubs"][i]}:${rank}`)));

/** Builds an auction dealt by North from compact calls such as "1S", "P", "X", "2NT". */
function auction(...calls: string[]): PublicBid[] {
  const strains: Record<string, string> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades", NT: "notrump" };
  return calls.map((call, index) => ({
    seat: SEATS[index % 4]!,
    bid: (call === "P" ? "pass" : call === "X" ? "double" : call === "XX" ? "redouble" : `${call[0]}${strains[call.slice(1)]}`) as Bid
  }));
}

const meaning = (calls: string[], style: "SAYC" | "2/1" = "SAYC", skill: "beginner" | "expert" = "expert") =>
  explainBid(auction(...calls), calls.length - 1, style, skill);

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

describe("highCardPoints", () => {
  it("counts aces, kings, queens and jacks", () => {
    expect(highCardPoints(hand("spades:A", "spades:K", "hearts:Q", "hearts:J", "clubs:T", "clubs:2"))).toBe(10);
  });
});

describe("explainBid", () => {
  it("warns against passing a forcing strong 2C opening", () => {
    expect(meaning(["2C", "P", "P"])).toContain("must respond");
    expect(meaning(["2D", "P", "P"])).toContain("No interest");
  });

  it("describes opening bids", () => {
    expect(meaning(["1S"])).toContain("12–21 points with at least five spades");
    expect(meaning(["P", "1C"])).toContain("at least three clubs");
    expect(meaning(["1NT"])).toContain("15–17 points");
    expect(meaning(["2C"])).toContain("Strong and artificial");
    expect(meaning(["2H"])).toContain("Weak two");
    expect(meaning(["3D"])).toContain("Preempt");
    expect(meaning(["P"])).toContain("Not enough to open");
  });

  it("describes responses to a suit opening in each style", () => {
    expect(meaning(["1H", "P", "1S"])).toContain("four or more spades and 6+ points");
    expect(meaning(["1H", "P", "2H"])).toContain("6–10 points");
    expect(meaning(["1H", "P", "3H"])).toContain("Limit raise");
    expect(meaning(["1C", "P", "3C"])).toContain("Limit raise: 10–12 points");
    expect(meaning(["1D", "1NT", "P", "2D"])).toContain("five or more diamonds");
    expect(meaning(["1C", "1NT", "P", "2C"])).toContain("Stayman");
    expect(meaning(["1C", "P", "3NT"])).toContain("13 or more points and no four-card major");
    expect(meaning(["1D", "P", "4NT"])).toContain("Blackwood");
    expect(meaning(["1S", "P", "1NT"], "SAYC")).toContain("6–10 points");
    expect(meaning(["1S", "P", "1NT"], "2/1")).toContain("Forcing 1NT");
    expect(meaning(["1S", "P", "2D"], "SAYC")).toContain("10+ points");
    expect(meaning(["1S", "P", "2D"], "2/1")).toContain("Forcing to game");
    expect(meaning(["1S", "P", "2NT"])).toContain("Jacoby 2NT");
    expect(meaning(["1H", "P", "P"])).toContain("Fewer than 6 points");
  });

  it("explains Jacoby 2NT answers, a reopening double, and a waiting 2NT after 2C", () => {
    expect(meaning(["1S", "P", "2NT", "P", "3S"])).toContain("18+ points and no short suit");
    expect(meaning(["1S", "P", "2NT", "P", "3NT"])).toContain("15–17 points");
    expect(meaning(["1S", "P", "2NT", "P", "4S"])).toContain("minimum opening");
    expect(meaning(["1S", "P", "2NT", "P", "3D"])).toContain("singleton or void in diamonds");
    expect(meaning(["1D", "1S", "P", "P", "X"])).toContain("Reopening double");
    expect(meaning(["2C", "P", "2D", "P", "2S", "P", "2NT"])).toContain("still forcing");
  });

  it("does not treat a passed hand's two-level response as game forcing", () => {
    expect(meaning(["P", "P", "1S", "P", "2D"], "2/1")).toContain("10–11 points");
  });

  it("explains Expert-only conventions only for an Expert bidder", () => {
    expect(meaning(["1H", "P", "3C"], "SAYC", "expert")).toContain("Splinter");
    expect(meaning(["1H", "P", "3C"], "SAYC", "beginner")).toContain("Jump shift");
    expect(meaning(["P", "P", "1S", "P", "2C"], "SAYC", "expert")).toContain("Reverse Drury");
    expect(meaning(["P", "P", "1S", "P", "2C"], "SAYC", "beginner")).toContain("10–11 points");
    expect(meaning(["P", "P", "1S", "P", "2C", "P", "2D"])).toContain("sound, full-strength opening");
    expect(meaning(["1NT", "2H", "2NT"], "SAYC", "expert")).toContain("Lebensohl");
    expect(meaning(["1NT", "2H", "2NT"], "SAYC", "beginner")).toContain("Invites game");
  });

  it("explains Stayman, transfers and their answers over notrump", () => {
    expect(meaning(["1NT", "P", "2C"])).toContain("Stayman");
    expect(meaning(["1NT", "P", "2C", "P", "2D"])).toContain("no four-card major");
    expect(meaning(["1NT", "P", "2C", "P", "2H"])).toContain("four hearts");
    expect(meaning(["1NT", "P", "2D"])).toContain("Jacoby transfer: five or more hearts");
    expect(meaning(["1NT", "P", "2D", "P", "2H"])).toContain("Completes the transfer to hearts");
    expect(meaning(["2NT", "P", "3C"])).toContain("Stayman");
    expect(meaning(["1NT", "P", "2NT"])).toContain("8–9 points");
    expect(meaning(["1NT", "P", "4C"])).toContain("Gerber");
    expect(meaning(["1NT", "P", "4C", "P", "4H"])).toContain("one ace");
    expect(meaning(["1NT", "P", "4NT"])).toContain("Quantitative");
  });

  it("explains a natural heart response after partner's 1NT overcall", () => {
    const reason = meaning(["P", "P", "1C", "1NT", "P", "2H"]);
    expect(reason).toContain("New suit opposite partner's overcall: a good suit of five or more hearts");
    expect(reason).not.toContain("Jacoby transfer");
  });

  it("explains 2 spades over 1NT as a natural weak six-card spade suit", () => {
    const calls = auction("1NT", "P", "2S");

    expect(explainBid(calls, 2)).toContain("Natural 2♠: a weak hand with a six-card spade suit");
  });

  it("explains competitive calls", () => {
    expect(meaning(["1D", "1S"])).toContain("Overcall: five or more spades");
    expect(meaning(["1D", "2S"])).toContain("Weak jump overcall");
    expect(meaning(["1D", "1NT"])).toContain("15–18 points");
    expect(meaning(["1D", "2NT"])).toContain("Unusual 2NT");
    expect(meaning(["1H", "2H"])).toContain("Michaels");
    expect(meaning(["1H", "X"])).toContain("Takeout double");
    expect(meaning(["1H", "X", "P", "1S"])).toContain("Answers the takeout double");
    expect(meaning(["1H", "X", "P", "2S"])).toContain("8–11 points");
    expect(meaning(["1D", "1S", "X"])).toContain("Negative double");
    expect(meaning(["1C", "1H", "1S"])).toContain("five or more spades");
    expect(meaning(["1D", "P", "1H", "1S", "X"])).toContain("Support double");
    expect(meaning(["1H", "X", "XX"])).toContain("10+ points");
    expect(meaning(["1NT", "X"])).toContain("Penalty double");
    expect(meaning(["1D", "1S", "P", "2S"])).toContain("Raises partner's overcall");
    expect(meaning(["1D", "1S", "P", "2D"])).toContain("good raise of partner's spades");
    expect(meaning(["1H", "1S", "2S"])).toContain("good raise of partner's hearts");
  });

  it("explains opener's rebids and ace asking", () => {
    expect(meaning(["1C", "P", "1S", "P", "1NT"])).toContain("12–14 points");
    expect(meaning(["1C", "P", "1S", "P", "2NT"])).toContain("18–19 points");
    expect(meaning(["1D", "P", "1S", "P", "2H"])).toContain("Reverse");
    expect(meaning(["1H", "P", "1S", "P", "2H"])).toContain("Rebids hearts");
    expect(meaning(["1H", "P", "1S", "P", "2S"])).toContain("Raises partner's spades");
    expect(meaning(["1C", "P", "1H", "P", "1S", "P", "2D"])).toContain("Fourth suit");
    expect(meaning(["2C", "P", "2D"])).toContain("Waiting bid");
    expect(meaning(["2C", "P", "2D", "P", "2S"])).toContain("real suit");
    expect(meaning(["2H", "P", "2NT"])).toContain("feature");
    expect(meaning(["2H", "P", "2NT", "P", "3H"])).toContain("minimum weak two");
    expect(meaning(["1S", "P", "3S", "P", "4NT"])).toContain("Blackwood");
    expect(meaning(["1S", "P", "3S", "P", "4NT", "P", "5D"])).toContain("one ace");
    expect(meaning(["1S", "P", "3S", "P", "4NT", "P", "5D", "P", "6S"])).toContain("Small slam");
    expect(meaning(["1S", "P", "2S", "P", "P"])).toContain("content to play in 2♠");
  });

  it("gives a non-empty meaning for every call the bots make", async () => {
    for (const style of ["SAYC", "2/1"] as const) {
      const bot = createBot({ skill: "expert", biddingStyle: style });
      for (let seed = 1; seed <= 60; seed++) {
        let game = createGameState({ deal: deal(shuffle(createDeck(), seededRandom(seed))), dealer: SEATS[seed % 4]!, vulnerability: "None" });
        while (game.phase === "auction") {
          const seat: Seat = game.currentActor;
          const result = applyAction(game, { type: "bid", seat, bid: await bot.chooseBid(game.hands[seat], game.auction, seat) });
          if (!result.ok) break;
          game = result.state;
          expect(explainBid(game.auction, game.auction.length - 1, style).length).toBeGreaterThan(10);
        }
      }
    }
  });
});

describe("suggestBid", () => {
  it("returns the Expert bot's call with its meaning", async () => {
    const opener = hand("spades:A", "spades:K", "spades:Q", "spades:5", "spades:4", "hearts:K", "hearts:3", "diamonds:8", "diamonds:7", "diamonds:2", "clubs:9", "clubs:6", "clubs:3");
    const hint = await suggestBid(opener, [], "north", "SAYC");
    expect(hint.bid).toBe("1spades");
    expect(hint.reason).toContain("five spades");
  });
});

describe("play hints", () => {
  const context = (seat: Seat, cards: Hand, trick: [Seat, string][], trump?: Hand[number]["suit"]): PlayContext => {
    const currentTrick = trick.map(([player, card]) => ({ seat: player, card: hand(card)[0]! }));
    return { seat, hand: cards, currentTrick, ...(currentTrick[0] ? { ledSuit: currentTrick[0].card.suit } : {}), ...(trump ? { trump } : {}) };
  };

  it("leads the top of touching honours and says so", async () => {
    const hint = await suggestPlay(context("west", hand("spades:K", "spades:Q", "spades:4", "hearts:8", "hearts:3"), []));
    expect(cardId(hint.card)).toBe(cardId({ suit: "spades", rank: "K" }));
    expect(hint.reason).toContain("top of touching honours");
  });

  it.each(["3", "5"])("explains third hand high after ♥4 and ♥%s", async (rank) => {
    const hint = await suggestPlay(context("south", hand("hearts:A", "hearts:Q", "hearts:2"), [
      ["north", "hearts:4"], ["east", "hearts:" + rank]
    ]));
    expect(hint.card.rank).toBe("A");
    expect(hint.reason).toContain("Third hand high");
    expect(hint.reason).not.toMatch(/touching|cheapest/);
  });

  it("plays low when partner is winning the trick", async () => {
    const hint = await suggestPlay(context("south", hand("hearts:K", "hearts:4", "clubs:2"), [["north", "hearts:A"], ["east", "hearts:3"]]));
    expect(cardId(hint.card)).toBe(cardId({ suit: "hearts", rank: "4" }));
    expect(hint.reason).toContain("Partner is already winning");
  });

  it("wins as cheaply as possible when an opponent is winning", async () => {
    const hint = await suggestPlay(context("south", hand("hearts:A", "hearts:J", "hearts:4"), [["west", "hearts:5"], ["north", "hearts:2"], ["east", "hearts:T"]]));
    expect(cardId(hint.card)).toBe(cardId({ suit: "hearts", rank: "J" }));
    expect(hint.reason).toContain("cheapest card");
  });

  it("ruffs an opponent's winner but not partner's", async () => {
    const cards = hand("spades:2", "spades:9", "clubs:3", "clubs:8");
    const ruff = await suggestPlay(context("south", cards, [["west", "hearts:A"]], "spades"));
    expect(ruff.card.suit).toBe("spades");
    expect(ruff.reason).toContain("ruff");
    const discard = await suggestPlay(context("south", cards, [["north", "hearts:A"], ["east", "hearts:3"]], "spades"));
    expect(cardId(discard.card)).toBe(cardId({ suit: "clubs", rank: "3" }));
    expect(discard.reason).toContain("partner is winning");
  });

  it("explains a forced card and a hopeless trick", () => {
    expect(explainPlay(context("south", hand("hearts:4", "clubs:2"), [["west", "hearts:A"]]), { suit: "hearts", rank: "4" })).toContain("only heart");
    expect(explainPlay(context("south", hand("hearts:4", "hearts:6"), [["west", "hearts:K"], ["north", "hearts:2"], ["east", "hearts:A"]]), { suit: "hearts", rank: "4" })).toContain("can't win");
  });

  it("always suggests a legal card", async () => {
    for (let seed = 1; seed <= 25; seed++) {
      let game = createGameState({ deal: deal(shuffle(createDeck(), seededRandom(seed))), dealer: "north", vulnerability: "None" });
      for (const bid of ["1spades", "pass", "pass", "pass"] as const) {
        const result = applyAction(game, { type: "bid", seat: game.currentActor, bid });
        if (!result.ok) throw new Error(result.error.message);
        game = result.state;
      }
      while (game.phase === "play") {
        const seat = game.currentActor;
        const hint = await suggestPlay({ seat, hand: game.hands[seat], currentTrick: game.currentTrick, ...(game.currentTrick[0] ? { ledSuit: game.currentTrick[0].card.suit } : {}), trump: "spades" });
        expect(hint.reason.length).toBeGreaterThan(5);
        const result = applyAction(game, { type: "play", seat, card: hint.card });
        expect(result.ok).toBe(true);
        if (!result.ok) break;
        game = result.state;
      }
    }
  });
});

describe("December export regressions", () => {

  it("explains the game raise after interference over a weak two", async () => {
    const hint = await suggestBid(holding("AQ9654.J83.T62.A"), auction("2D", "2H", "3C"), "west");
    expect(hint.bid).toBe("4hearts");
    expect(hint.reason).toContain("Raises partner's overcall to game in hearts");
  });

  it.each(["SAYC", "2/1"] as const)("shows hearts first with two four-card majors after 1♣–1♦ in %s", async (style) => {
    const prior = auction("P", "P", "1C", "P", "1D", "P");
    const bot = createBot({ skill: "beginner", biddingStyle: style });
    for (const cards of ["9842.AK95.K6.A76", "AK95.9842.K6.A76"]) {
      const opener = holding(cards);
      expect(await suggestBid(opener, prior, "south", style)).toMatchObject({
        bid: "1hearts", reason: expect.stringContaining("four or more hearts")
      });
      expect(await bot.chooseBid(opener, prior, "south")).toBe("1hearts");
    }
    expect((await suggestBid(holding("9842.AK9.K6.A762"), prior, "south", style)).bid).toBe("1spades");
  });

  it("recognizes Stayman after a strong rebid with leading passes", () => {
    const ask = ["P", "P", "2C", "P", "2D", "P", "2NT", "P", "3C"];
    expect(meaning(ask)).toContain("Stayman");
    expect(meaning([...ask, "P", "3D"])).toContain("no four-card major");
  });

  it("distinguishes Puppet answers and responder's opposite major", () => {
    const ask = ["P", "2NT", "P", "3C", "P"];
    expect(meaning([...ask, "3D"], "SAYC", "beginner")).toContain("no four-card major");
    expect(meaning([...ask, "3D"])).toContain("at least one four-card major");
    expect(meaning([...ask, "3NT"])).toContain("no four- or five-card major");
    expect(meaning([...ask, "3H"])).toContain("five hearts");
    expect(meaning([...ask, "3D", "P", "3S"])).toContain("four hearts");
  });

  it.each(["SAYC", "2/1"] as const)("avoids a false reverse in %s", async biddingStyle => {
    for (const skill of ["beginner", "intermediate", "advanced", "expert"] as const) {
      const bot = createBot({ skill, biddingStyle });
      expect(await bot.chooseBid(holding("T43.AK43.K52.AKJ"), auction("P","1C","P","1S","P"), "east")).toBe("2notrump");
    }
  });

  it("explains the actual trump ace lead", async () => {
    const hint = await suggestPlay({ hand: holding("85.942.A742.A753"), seat: "west", currentTrick: [], trump: "diamonds" });
    expect(hint.card).toEqual({ suit: "diamonds", rank: "A" });
    expect(hint.reason).toContain("ace of trumps");
  });

  it("uses ordinary Stayman with a non-Expert partner in both directions", async () => {
    const prior = auction("P", "2NT", "P", "3C", "P");
    const opener = holding("964.AK9.AKQ3.A94");
    for (const partnerSkill of ["advanced", "expert"] as const) {
      const bot = createBot({ skill: "expert", partnerSkill, biddingStyle: "SAYC" });
      const bid = await bot.chooseBid(opener, prior, "east");
      expect(bid).toBe(partnerSkill === "advanced" ? "3diamonds" : "3notrump");
      const history = [...prior, { seat: "east" as const, bid }];
      const reason = explainBid(history, 5, "SAYC", "expert", partnerSkill);
      expect(await suggestBid(opener, prior, "east", "SAYC", partnerSkill)).toEqual({ bid, reason });
      expect(reason.includes("Puppet")).toBe(partnerSkill === "expert");
      expect(explainBid(history, 3, "SAYC", partnerSkill, "expert").includes("Puppet")).toBe(partnerSkill === "expert");
    }
  });

  it("requires a longer first suit even with reverse strength", async () => {
    const bot = createBot({ skill: "advanced", biddingStyle: "SAYC" });
    const prior = auction("1D", "P", "1S", "P");
    expect(await bot.chooseBid(holding("32.AKQ2.AK32.Q32"), prior, "north")).toBe("2notrump");
    expect(await bot.chooseBid(holding("32.AKQ2.AK432.32"), prior, "north")).toBe("2hearts");
    expect(meaning(["1D", "P", "1S", "P", "2H"])).toContain("16+");
  });

  it.each([
    ["Q863.A9853.J3.Q3", "hearts:5"],
    ["JT973.J762.J8.86", "spades:J"],
    ["K972.T9542.T.Q65", "hearts:4"],
    ["KQT73.4.985.A872", "spades:K"]
  ])("preserves NT leads for %s", async (shape, expected) => {
    for (const skill of ["beginner", "intermediate", "advanced", "expert"] as const) {
      const bot = createBot({ skill, biddingStyle: "SAYC" });
      expect(cardId(await bot.chooseCard({ seat: "north", currentTrick: [], hand: holding(shape) }))).toBe(expected);
    }
  });

  it("only trials a natural major or a directed lead with appropriate public evidence", () => {
    const context = { seat: "east" as const, hand: holding("32.AKQ2.AK432.32"), currentTrick: [] };
    expect(trialLead(context)).toBeUndefined();
    expect(trialLead({ ...context, auction: auction("P", "P", "P", "1H", "1NT", "P", "P", "P") })?.suit).toBe("hearts");
    expect(trialLead({ ...context, auction: auction("1NT", "P", "2C", "X", "3NT", "P", "P", "P") })?.suit).toBe("clubs");
    expect(trialLead({ ...context, auction: auction("1NT", "P", "2C", "P", "3NT", "P", "P", "P") })).toBeUndefined();
  });
});

describe("bid hints that follow simulated bidding", () => {
  /** A solver that gives declarer the same tricks in a strain on every layout. */
  const taking = (tricks: Readonly<Record<string, number>>): DoubleDummySolver => ({
    scoreCards: async (positions) => positions.map(({ trump }) => new Map([["any", 13 - (tricks[trump ?? "notrump"] ?? 0)]]))
  });
  const invited = auction("1H", "P", "2H", "P", "3H", "P"), raiser = "874.K952.Q63.J52";
  const contested = auction("1H", "1S", "2H", "3S", "P", "P"), competitor = "72.K853.A4.JT762";
  const hint = (cards: string, prior: PublicBid[], doubleDummy?: DoubleDummySolver) =>
    suggestBid(holding(cards), prior, "south", "SAYC", "expert", true, doubleDummy && { doubleDummy, vulnerability: "None" });

  it("suggests a game the layouts make, and says how often and what it gains", async () => {
    const { bid, reason } = await hint(raiser, invited, taking({ hearts: 10 }));
    expect(bid).toBe("4hearts");
    expect(reason).toMatch(/Makes on 20 of 20 likely layouts \(about \+\d+ IMPs a board over Pass\)\.$/);
  });

  it("leaves out a game that was never close", async () => {
    expect(await hint(raiser, invited, taking({ hearts: 9 }))).toEqual(await hint(raiser, invited));
  });

  it("mentions a game that makes too seldom to bid", async () => {
    // Game makes on every third layout.
    const seldom: DoubleDummySolver = { scoreCards: async (positions) => positions.map((_, index) => new Map([["any", index % 3 === 0 ? 3 : 4]])) };
    const { bid, reason } = await hint(raiser, invited, seldom);
    expect(bid).toBe("pass");
    expect(reason).toMatch(/4♥ makes on 7 of 20 likely layouts, too few to bid it\.$/);
  });

  it("explains a competitive call against the rules' call", async () => {
    const bidOn = await hint(competitor, contested, taking({ spades: 9, hearts: 10 }));
    expect(bidOn.bid).toBe("4hearts");
    expect(bidOn.reason).toMatch(/Beats Pass on (\d+) of \1 likely layouts \(about \+\d+ IMPs a board\)\.$/);
    expect((await hint(competitor, contested, taking({ spades: 6, hearts: 7 }))).bid).toBe("double");
    const kept = await hint(competitor, contested, taking({ spades: 9, hearts: 7 }));
    expect(kept.bid).toBe("pass");
    expect(kept.reason).toMatch(/No other call tried does clearly better on \d+ likely layouts\.$/);
  });

  it("falls back to the rules' call and meaning when solving fails", async () => {
    const failing: DoubleDummySolver = { scoreCards: async () => { throw new Error("worker failed"); } };
    expect(await hint(competitor, contested, failing)).toEqual(await hint(competitor, contested));
  });

  it("is the simulated Expert's own call", async () => {
    const doubleDummy = taking({ spades: 9, hearts: 10 });
    const bot = createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" }, { doubleDummy });
    for (const [cards, prior] of [[raiser, invited], [competitor, contested]] as const) {
      expect((await hint(cards, prior, doubleDummy)).bid).toBe(await bot.chooseBid(holding(cards), prior, "south"));
    }
  });
});
