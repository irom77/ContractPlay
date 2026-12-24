import type { Seat } from "@contractplay/core";
import type { PublicGame } from "@contractplay/protocol";
import { partnerOf, seats } from "./labels.js";

/** Dummy's seat, once the table may see that hand: from the opening lead, or while a MiniBridge declarer picks a contract. */
export function visibleDummy(game: PublicGame, showMiniBridgeDummy = false): Seat | undefined {
  if (game.phase === "contract-choice") return showMiniBridgeDummy ? partnerOf(game.currentActor) : undefined;
  if (!game.contract) return undefined;
  return game.currentTrick.length > 0 || game.completedTricks.length > 0 || game.phase === "complete" ? partnerOf(game.contract.declarer) : undefined;
}

type Viewer = {
  bottomSeat: Seat;
  /** The seat the viewer acts for now, if any. */
  actingSeat?: Seat | undefined;
  /** The bottom hand is the viewer's to see even when they are not acting. */
  showBottomHand: boolean;
  showMiniBridgeDummy?: boolean;
};

/**
 * The game as the viewer may see it, with every other hand emptied, as the server sends an online table. A solo game
 * holds all four hands and the table draws every hand it is given, so solo must pass its game through this.
 */
export function withVisibleHands<Game extends PublicGame>(game: Game, { bottomSeat, actingSeat, showBottomHand, showMiniBridgeDummy }: Viewer): Game {
  const dummy = visibleDummy(game, showMiniBridgeDummy);
  // Declarer keeps their own cards in view while playing from dummy.
  const bottomShown = showBottomHand || (actingSeat !== undefined && actingSeat === dummy);
  const visible = (seat: Seat) => seat === dummy || seat === actingSeat || (bottomShown && seat === bottomSeat);
  return { ...game, hands: Object.fromEntries(seats.map((seat) => [seat, visible(seat) ? game.hands[seat] : []])) as unknown as Game["hands"] };
}
