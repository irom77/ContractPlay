/**
 * An exact double-dummy solver in plain TypeScript, so it runs anywhere the bots run (browser, Worker, Node). It sees
 * every hand it is given; bots give it only layouts they built from what they can see (`layouts.ts`), never the deal.
 *
 * Cards are bitmasks: `hands[seat * 4 + suit]` has bit `rank` set, with seats N, E, S, W, suits S, H, D, C (the core
 * order, also DDS's) and ranks 2 (bit 0) to ace (bit 12). A move is encoded as `rank * 4 + suit`.
 *
 * The search asks yes-or-no questions ("can North–South take `need` more tricks?") with alpha-beta cut-offs, one
 * representative card per run of equivalent cards, and a transposition table of trick-count bounds at trick boundaries.
 * Exact counts come from a few such questions. `scripts/dd-check.mjs` compares it card by card with bridge-dds.
 */

export type DdPlay = Readonly<{ seat: number; suit: number; rank: number }>;
export type DdPosition = Readonly<{
  hands: readonly number[];
  /** Trump suit index, or -1 for notrump. */
  trump: number;
  /** The seat that led the trick in progress, or that is to lead. */
  leader: number;
  /** Cards already played to the trick in progress, in order (at most three). */
  trick: readonly DdPlay[];
}>;
/** `stats.nodes` accumulates the nodes each call searched, so a caller can share one budget across calls. */
export type DdOptions = Readonly<{ maxNodes?: number; stats?: { nodes: number } }>;

export const DEFAULT_MAX_NODES = 2_000_000;
const budgetSpent: unique symbol = Symbol("double-dummy budget spent");
const MAX_PLY = 56;
const MOVES_PER_PLY = 13;

// Zobrist keys for (card, owner) and for the leader, in two 32-bit halves combined into a 53-bit map key.
const zobrist = (() => {
  let state = 0x2545f491;
  const next = (): number => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return state >>> 0; };
  const cards = new Int32Array(52 * 4 * 2);
  for (let index = 0; index < cards.length; index++) cards[index] = next() | 0;
  const leaders = new Int32Array(8);
  for (let index = 0; index < leaders.length; index++) leaders[index] = next() | 0;
  return { cards, leaders };
})();
const zobIndex = (suit: number, rank: number, owner: number): number => ((suit * 13 + rank) * 4 + owner) * 2;

const popcount = (mask: number): number => { let count = 0; while (mask) { mask &= mask - 1; count++; } return count; };

/** A search over one position. The transposition table holds facts about positions, so it is shared by every query. */
class Search {
  readonly hands: Int32Array;
  readonly trump: number;
  readonly gone = new Int32Array(4);
  // One slot per card played, so backtracking never overwrites an earlier trick: the trick in progress is the last
  // `count` slots before `ply`. The undo slots hold what each card's play changed.
  readonly trickSuit = new Int32Array(MAX_PLY);
  readonly trickRank = new Int32Array(MAX_PLY);
  readonly undoSeat = new Int32Array(MAX_PLY);
  readonly undoLeader = new Int32Array(MAX_PLY);
  readonly undoWinner = new Int32Array(MAX_PLY);
  readonly undoWinSuit = new Int32Array(MAX_PLY);
  readonly undoWinRank = new Int32Array(MAX_PLY);
  readonly undoWon = new Int32Array(MAX_PLY);
  readonly moveBuffer = new Int32Array(MAX_PLY * MOVES_PER_PLY);
  readonly keyBuffer = new Int32Array(MOVES_PER_PLY);
  ply = 0;
  leader: number;
  count = 0;
  winner = -1;
  winSuit = -1;
  winRank = -1;
  /** 1 when the trick just completed went to North–South. */
  wonNS = 0;
  h1 = 0;
  h2 = 0;
  nodes = 0;
  readonly maxNodes: number;
  /** North–South's tricks from a trick boundary: `lower | upper << 4`. */
  readonly table = new Map<number, number>();

  constructor(position: DdPosition, maxNodes: number) {
    if (position.trick.length > 3) throw new RangeError("A trick in progress has at most three cards");
    if (position.hands.length !== 16) throw new RangeError("A position has sixteen rank masks");
    this.hands = Int32Array.from(position.hands);
    this.trump = position.trump;
    this.leader = position.leader;
    this.maxNodes = maxNodes;
    const held = [0, 0, 0, 0];
    for (let seat = 0; seat < 4; seat++) {
      for (let suit = 0; suit < 4; suit++) {
        const mask = this.hands[seat * 4 + suit]!;
        if (mask & ~0x1fff) throw new RangeError("Rank masks have 13 bits");
        if (held[suit]! & mask) throw new RangeError("A card is held twice");
        held[suit]! |= mask;
        for (let rank = 0; rank < 13; rank++) if (mask & (1 << rank)) this.hash(suit, rank, seat);
      }
    }
    for (const play of position.trick) {
      if (held[play.suit]! & (1 << play.rank)) throw new RangeError("A played card is still held");
      held[play.suit]! |= 1 << play.rank;
      if (play.seat !== (this.leader + this.count) % 4) throw new RangeError("The trick is not in turn");
      this.place(play.seat, play.suit, play.rank);
    }
    for (let suit = 0; suit < 4; suit++) this.gone[suit] = ~held[suit]! & 0x1fff;
    // Players who have played to the trick in progress hold one card fewer than those still to play.
    const left = this.left;
    for (let seat = 0; seat < 4; seat++) {
      const played = (seat - this.leader + 4) % 4 < this.count;
      if (this.cardsOf(seat) !== (played ? left - 1 : left)) throw new RangeError("Hands do not hold the right number of cards");
    }
  }

  hash(suit: number, rank: number, owner: number): void {
    const index = zobIndex(suit, rank, owner);
    this.h1 ^= zobrist.cards[index]!;
    this.h2 ^= zobrist.cards[index + 1]!;
  }

  /** Records a card in the trick in progress, without touching the hands. */
  place(seat: number, suit: number, rank: number): void {
    this.trickSuit[this.ply] = suit;
    this.trickRank[this.ply] = rank;
    this.ply++;
    this.count++;
    if (this.winSuit < 0 || (suit === this.winSuit && rank > this.winRank) || (suit === this.trump && this.winSuit !== this.trump)) {
      this.winner = seat;
      this.winSuit = suit;
      this.winRank = rank;
    }
  }

  get toAct(): number { return (this.leader + this.count) & 3; }
  cardsOf(seat: number): number {
    return popcount(this.hands[seat * 4]!) + popcount(this.hands[seat * 4 + 1]!) + popcount(this.hands[seat * 4 + 2]!) + popcount(this.hands[seat * 4 + 3]!);
  }
  /** Tricks still to play, counting the one in progress: the cards the player to act holds. */
  get left(): number { return this.cardsOf(this.toAct); }

  /** Plays a card for the seat to act. Returns true when it completed the trick (then `wonNS` says who won it). */
  play(move: number): boolean {
    const seat = this.toAct, suit = move & 3, rank = move >> 2, ply = this.ply;
    this.undoSeat[ply] = seat;
    this.undoLeader[ply] = this.leader;
    this.undoWinner[ply] = this.winner;
    this.undoWinSuit[ply] = this.winSuit;
    this.undoWinRank[ply] = this.winRank;
    this.undoWon[ply] = this.wonNS;
    this.hands[seat * 4 + suit]! &= ~(1 << rank);
    this.hash(suit, rank, seat);
    this.place(seat, suit, rank);
    if (this.count < 4) return false;
    for (let index = ply - 3; index <= ply; index++) this.gone[this.trickSuit[index]!]! |= 1 << this.trickRank[index]!;
    this.wonNS = (this.winner & 1) === 0 ? 1 : 0;
    this.leader = this.winner;
    this.count = 0;
    this.winner = -1;
    this.winSuit = -1;
    this.winRank = -1;
    return true;
  }

  /** Takes back the last card played. */
  unplay(): void {
    const ply = --this.ply;
    const seat = this.undoSeat[ply]!, suit = this.trickSuit[ply]!, rank = this.trickRank[ply]!;
    if (this.count === 0) {
      for (let index = ply - 3; index <= ply; index++) this.gone[this.trickSuit[index]!]! &= ~(1 << this.trickRank[index]!);
      this.count = 3;
    } else {
      this.count--;
    }
    this.leader = this.undoLeader[ply]!;
    this.winner = this.undoWinner[ply]!;
    this.winSuit = this.undoWinSuit[ply]!;
    this.winRank = this.undoWinRank[ply]!;
    this.wonNS = this.undoWon[ply]!;
    this.hands[seat * 4 + suit]! |= 1 << rank;
    this.hash(suit, rank, seat);
  }

  /**
   * Writes one card for each run of equivalent cards into the move buffer at this ply, in search order, and returns how
   * many. Leads try high cards first; followers try the cheapest card that takes the lead, then low cards.
   */
  moves(seat: number): number {
    const base = this.ply * MOVES_PER_PLY;
    const led = this.count > 0 ? this.trickSuit[this.ply - this.count]! : -1;
    const following = led >= 0 && this.hands[seat * 4 + led]! !== 0;
    const partnerWinning = this.count > 0 && (this.winner & 1) === (seat & 1);
    let found = 0;
    for (let suit = 0; suit < 4; suit++) {
      if (following && suit !== led) continue;
      const mask = this.hands[seat * 4 + suit]!;
      if (!mask) continue;
      const gone = this.gone[suit]!;
      const trumpCard = suit === this.trump ? 1 : 0;
      let inRun = false;
      for (let rank = 12; rank >= 0; rank--) {
        const bit = 1 << rank;
        if (mask & bit) {
          if (!inRun) {
            let key: number;
            if (led < 0) key = 12 - rank;
            else {
              const takesLead = !partnerWinning && (suit === this.winSuit ? rank > this.winRank : trumpCard === 1);
              key = ((takesLead ? 0 : 2) + trumpCard) * 16 + rank;
            }
            // Insertion sort by key; the buffer for this ply is at most thirteen long.
            let at = found++;
            while (at > 0 && this.keyBuffer[at - 1]! > key) {
              this.keyBuffer[at] = this.keyBuffer[at - 1]!;
              this.moveBuffer[base + at] = this.moveBuffer[base + at - 1]!;
              at--;
            }
            this.keyBuffer[at] = key;
            this.moveBuffer[base + at] = rank * 4 + suit;
          }
          inRun = true;
        } else if (!(gone & bit)) inRun = false;
      }
    }
    return found;
  }

  /** Whether North–South can take at least `need` of the `left` tricks still to play, counting the one in progress. */
  canTake(need: number, left: number): boolean {
    if (++this.nodes > this.maxNodes) throw budgetSpent;
    if (need <= 0) return true;
    if (need > left) return false;
    if (this.count !== 0) return this.tryMoves(need, left);
    if (left === 1) return (this.lastTrick() & 1) === 0;
    const key = (this.h1 ^ zobrist.leaders[this.leader]!) * 0x200000 + ((this.h2 ^ zobrist.leaders[this.leader + 4]!) & 0x1fffff);
    const entry = this.table.get(key);
    let lower = 0, upper = left;
    if (entry !== undefined) {
      lower = entry & 15;
      upper = entry >> 4;
      if (lower >= need) return true;
      if (upper < need) return false;
    }
    const result = this.tryMoves(need, left);
    if (result) lower = need;
    else upper = need - 1;
    this.table.set(key, lower | upper << 4);
    return result;
  }

  /** The seat that wins the last trick when every hand holds one card. */
  lastTrick(): number {
    let winner = this.leader, winSuit = -1, winRank = -1;
    for (let offset = 0; offset < 4; offset++) {
      const seat = (this.leader + offset) & 3;
      for (let suit = 0; suit < 4; suit++) {
        const mask = this.hands[seat * 4 + suit]!;
        if (!mask) continue;
        const rank = 31 - Math.clz32(mask);
        if (winSuit < 0 || (suit === winSuit && rank > winRank) || (suit === this.trump && winSuit !== this.trump)) { winner = seat; winSuit = suit; winRank = rank; }
      }
    }
    return winner;
  }

  tryMoves(need: number, left: number): boolean {
    const seat = this.toAct;
    const northSouth = (seat & 1) === 0;
    const count = this.moves(seat);
    const base = this.ply * MOVES_PER_PLY;
    for (let index = 0; index < count; index++) {
      const result = this.play(this.moveBuffer[base + index]!)
        ? this.canTake(need - this.wonNS, left - 1)
        : this.canTake(need, left);
      this.unplay();
      if (result === northSouth) return result;
    }
    return !northSouth;
  }

  /** North–South's tricks from here with best play, searching up or down from a guess. */
  tricksNS(left: number, guess: number): number {
    let tricks = Math.max(0, Math.min(left, guess));
    if (this.canTake(tricks, left)) {
      while (tricks < left && this.canTake(tricks + 1, left)) tricks++;
    } else {
      do tricks--; while (tricks > 0 && !this.canTake(tricks, left));
    }
    return tricks;
  }

  /** North–South's tricks from here after the side to act plays `move`, counting the trick in progress. */
  afterMove(move: number, left: number, guess: number): number {
    const tricks = this.play(move) ? this.wonNS + this.tricksNS(left - 1, guess - this.wonNS) : this.tricksNS(left, guess);
    this.unplay();
    return tricks;
  }

  /** The held cards of the run `move` represents: it and every lower card that only gone cards separate from it. */
  run(move: number): number[] {
    const seat = this.toAct, suit = move & 3;
    const mask = this.hands[seat * 4 + suit]!;
    const cards = [move];
    for (let rank = (move >> 2) - 1; rank >= 0; rank--) {
      const bit = 1 << rank;
      if (mask & bit) cards.push(rank * 4 + suit);
      else if (!(this.gone[suit]! & bit)) break;
    }
    return cards;
  }
}

function guarded<T>(work: () => T): T | undefined {
  try {
    return work();
  } catch (thrown) {
    if (thrown === budgetSpent) return undefined;
    throw thrown;
  }
}

/** Tricks the side to act takes from here with best play by everyone, counting the trick in progress; undefined past the node budget. */
export function solveTricks(position: DdPosition, options: DdOptions = {}): number | undefined {
  const search = new Search(position, options.maxNodes ?? DEFAULT_MAX_NODES);
  try {
    return guarded(() => {
      const left = search.left;
      const ns = search.tricksNS(left, left >> 1);
      return (search.toAct & 1) === 0 ? ns : left - ns;
    });
  } finally {
    if (options.stats) options.stats.nodes += search.nodes;
  }
}

/**
 * Tricks the side to act takes after each legal card it could play, keyed by `rank * 4 + suit` (as DDS `SolveBoard`
 * with `solutions = 3` reports them); undefined past the node budget, which counts every card's search together.
 */
export function scoreMoves(position: DdPosition, options: DdOptions = {}): Map<number, number> | undefined {
  const search = new Search(position, options.maxNodes ?? DEFAULT_MAX_NODES);
  try {
    return scoreAll(search);
  } finally {
    if (options.stats) options.stats.nodes += search.nodes;
  }
}

function scoreAll(search: Search): Map<number, number> | undefined {
  return guarded(() => {
    const left = search.left;
    const northSouth = (search.toAct & 1) === 0;
    const count = search.moves(search.toAct);
    const moves = Array.from(search.moveBuffer.subarray(search.ply * MOVES_PER_PLY, search.ply * MOVES_PER_PLY + count));
    const scores = new Map<number, number>();
    let guess = left >> 1;
    for (const move of moves) {
      const ns = search.afterMove(move, left, guess);
      guess = ns;
      const score = northSouth ? ns : left - ns;
      for (const card of search.run(move)) scores.set(card, score);
    }
    return scores;
  });
}

/** Builds a position's rank masks from cards given as suit and rank indexes. */
export function handMasks(hands: readonly (readonly Readonly<{ suit: number; rank: number }>[])[]): number[] {
  const masks = new Array<number>(16).fill(0);
  hands.forEach((cards, seat) => { for (const { suit, rank } of cards) masks[seat * 4 + suit]! |= 1 << rank; });
  return masks;
}
