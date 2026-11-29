import type { HandLayout } from "./handLayout.js";
import type { BiddingHistoryOrder } from "./biddingHistoryOrder.js";

/** Browser remembered preferences shared by solo and online table settings. */
export function UserPreferences({ handLayout, onHandLayout, oneTap, onOneTap, biddingHistoryOrder, onBiddingHistoryOrder }: {
  handLayout: HandLayout;
  onHandLayout(value: HandLayout): void;
  oneTap: boolean;
  onOneTap(value: boolean): void;
  biddingHistoryOrder: BiddingHistoryOrder;
  onBiddingHistoryOrder(value: BiddingHistoryOrder): void;
}) {
  return <>
    <label>Cards<select aria-label="Cards" value={handLayout} onChange={(event) => onHandLayout(event.target.value as HandLayout)}>
      <option value="fan">Fanned</option><option value="line">In a line</option>
    </select></label>
    <label className="setup-check"><input aria-label="Bid with one tap" type="checkbox" checked={oneTap} onChange={(event) => onOneTap(event.target.checked)} />Bid with one tap</label>
    <label>Bidding history<select aria-label="Bidding history" value={biddingHistoryOrder} onChange={(event) => onBiddingHistoryOrder(event.target.value as BiddingHistoryOrder)}>
      <option value="newest">Newest bid nearest</option><option value="chronological">Earliest bid nearest</option>
    </select></label>
  </>;
}
