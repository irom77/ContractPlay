import { hintSource } from "../benHints.js";
import { LimitSettings } from "./LimitSettings.js";
import { SeatSwapStatus } from "./SeatSwapStatus.js";
import { GameProgress, rubberHandLabel } from "../table/GameProgress.js";
import { usePreviewMode } from "../ContractPlayBrand.js";
import { ReplayButton } from "../table/ExpertReplay.js";
import { useEffect, useRef, useState } from "react";
import { cardId, emptyRubber, explainableDefenders, forcedCard, partnership, summarizeRubber, type Bid, type GameAction, type PlayContext, type Seat, type TrickCard } from "@contractplay/core";
import { loadSoloData, saveSoloData, type OwnCharacter, type SavedHand, type StorageLike } from "@contractplay/persistence";
import type { PublicGame, RefusalReason, SeatInfo, TableView as TableViewData } from "@contractplay/protocol";
import { explainBid, highCardPoints, ONLINE_BOT, suggestBid, suggestPlay } from "@contractplay/bots";
import { createHandName, savedHandName } from "../handNames.js";
import { retainHandHistory } from "../handHistoryRetention.js";
import { GameMenu, type GameMenuItem } from "../table/GameMenu.js";
import { FullscreenButton, useFullscreen } from "../table/FullscreenButton.js";
import { ReloadButton } from "../table/ReloadButton.js";
import { AgreementsButton } from "../table/AgreementsButton.js";
import { TakeBackButton } from "../table/TakeBackButton.js";
import { FORCED_PLAY_MS, forcedPlayEnabled } from "../table/forcedPlay.js";
import { browserStorage, loadHandLayout, saveHandLayout, type HandLayout } from "../table/handLayout.js";
import { loadConfirmCalls, saveConfirmCalls } from "../table/confirmCalls.js";
import { loadBiddingHistoryOrder, saveBiddingHistoryOrder, type BiddingHistoryOrder } from "../table/biddingHistoryOrder.js";
import { UserPreferences } from "../table/UserPreferences.js";
import { queuedPlay, queueStillValid, type QueuedCard } from "../table/queuedCard.js";
import { bottomSeatFor } from "../table/bottomSeat.js";
import { TableView } from "../table/TableView.js";
import { useDealAnimation } from "../table/DealAnimation.js";
import { Agreements } from "../table/Agreements.js";
import { useBackdropDismiss, useDismiss } from "../dismiss.js";
import { ClaimPanel } from "../table/ClaimPanel.js";
import { DraggableBanner } from "../table/DraggableBanner.js";
import { handsOnCard, playerSideNames, Scorecard } from "../table/Scorecard.js";
import { botName, cardLabel, claimRejectedText, compactCallLabel, contractText, pendingClaimText, isCallAvailable, partnerOf, samePartnership, seatNames, sortHand, suitSymbols, seats as seatOrder } from "../table/labels.js";
import { connectTable as defaultConnect, type ConnectionStatus, type TableConnection } from "./connection.js";
import { loadIdentity, type Identity } from "./identity.js";
import { currentAccount, type AccountSession } from "./auth.js";
import { syncOnlineHands, uploadOnlineHand } from "./handHistory.js";
import { syncBotResults, uploadBotResult } from "./botResultsSync.js";
import { benAvailable } from "../benBots.js";
import { syncCharacters } from "./charactersSync.js";
import { charactersFor, loadOwnCharacters } from "../ownCharacters.js";
import { loadPartnerResults, onlineCast, partnerResultOf, recordPartnerResult, type PartnerResult } from "../partnerResults.js";
import { NameGate } from "./Lobby.js";
import { savedHandFrom } from "./savedHand.js";
import { DealButton, HandResultSummary, InvalidationControl, resultFields, SeatingPanel, type Outgoing } from "./SeatingPanel.js";
import { FieldResult } from "../table/FieldResult.js";
import { replayNotice } from "../replays.js";
import { benchmarkAdminApi, type BenchmarkAdminApi } from "./benchmarkStop.js";
import { StopRunButton } from "./StopRunButton.js";
import { FeedbackDialog } from "../feedback/FeedbackDialog.js";
import { onlineFeedbackDiagnostics, type FeedbackDiagnostics } from "../feedback/diagnostics.js";
import { CallCheck, CallControls, SeatCall } from "../call/CallControls.js";
import type { CallView, VoiceCall } from "../call/tableCall.js";
import { useTableCall } from "../call/useTableCall.js";
import { captureTableScreenshot } from "../feedback/screenshot.js";

/** How long the host waits on a present player's turn before "Hand to a bot" is offered (the service's limit). */
const IDLE_MS = 120_000;
const TRICK_HOLD_MS = 2000;
const NOTICE_MS = 5000;
const HINTS_STORAGE_KEY = "contractplay.hints";
/** Where the player last dragged the Auto play / bot-playing banner. */
const resumeBannerKey = "contractplay.resumeBanner";

export type OnlineTableProps = {
  baseUrl: string; tableId: string; storage: StorageLike; onLeave(): void;
  /** Connect without a player identity and render only the benchmark observer view. */
  observer?: true;
  /** The benchmark admin calls behind the observer's Stop button (the UI previews supply their own). */
  benchmarkAdmin?: BenchmarkAdminApi;
  connect?: typeof defaultConnect;
  /** Opens the game menu on arrival (the UI previews show it this way). */
  menuOpen?: boolean;
  initialSettingsOpen?: boolean;
  /** A session supplied by a parent, or null for an explicit guest/preview. Omit to restore the session. */
  account?: AccountSession | null;
  /** Opens the Rubber score dialog on arrival (the UI previews show it this way). */
  rubberOpen?: boolean;
  /** Show the previous result during this hand in UI previews. */
  initialReviewAt?: number;
  /** Starts with this card queued (the UI previews show a queued card this way). */
  initialQueued?: QueuedCard;
  /** Starts with this call picked in the bidding box, its meaning shown (the UI previews show a picked call this way). */
  initialSelectedCall?: Bid;
  /** Replaces the table's voice call, with its menu open or not (the UI previews never use a real one). */
  previewCall?: { call: VoiceCall; menuOpen: boolean };
  /** Whether this player may give seats to the BEN engine; asks the server by default (the UI previews answer themselves). */
  checkBen?: () => Promise<boolean>;
};

function refusalText(reason: RefusalReason): string | undefined {
  if (reason === "stale") return undefined;
  if (reason === "seat-taken") return "That seat was just taken.";
  if (reason === "not-your-turn") return "It isn't your turn.";
  return "That isn't possible right now.";
}

function sessionLabel(session: NonNullable<TableViewData["session"]>): string {
  const progress = session.complete ? "Session complete"
    : session.waitingForTables ? `Board ${session.board} complete · waiting for other tables`
      : `Board ${session.board} · ${session.position} of ${session.boardCount}`;
  if (session.completedBoards === 0) return progress;
  const metric = session.scoring === "matchpoints" ? `${session.matchpoints.percentage.toFixed(1)}% matchpoints` : `${session.crossImps} cross-IMPs`;
  return `${progress} · Place ${session.rank} of ${session.tableCount} · ${metric}`;
}

const isLive = (game: PublicGame | undefined): boolean => game?.phase === "auction" || game?.phase === "contract-choice" || game?.phase === "play";

/** Calls and cards so far in the hand; it goes down only when someone takes an action back. */
const actionCount = (game: PublicGame | undefined): number =>
  game ? game.auction.length + game.completedTricks.length * 4 + game.currentTrick.length : 0;

/** The seat that decides a card for `seat`, including a human dummy taking over for a bot declarer. */
function cardDecider(game: PublicGame, seats: TableViewData["seats"], seat: Seat): Seat {
  const declarer = game.contract?.declarer;
  if (!declarer) return seat;
  const dummy = partnerOf(declarer);
  const dummyInfo = seats[dummy];
  const humanDummyControls = seats[declarer].kind === "bot" && dummyInfo.kind === "human" &&
    (dummyInfo.standIn !== undefined || !dummyInfo.away);
  if (humanDummyControls && (seat === declarer || seat === dummy)) return dummy;
  return seat === dummy ? declarer : seat;
}

/** The seat that decides the current turn. */
function deciderOf(game: PublicGame, seats: TableViewData["seats"]): Seat {
  return game.phase === "play" ? cardDecider(game, seats, game.currentActor) : game.currentActor;
}

/**
 * Seats whose queued card the viewer keeps during play: every seat whose cards the viewer decides (their own, dummy's
 * as declarer, or both declaring hands as a human dummy for a bot declarer). None while a bot plays for the viewer or
 * a claim is pending.
 */
function queueOwnerSeats(view: TableViewData): Seat[] {
  const game = view.game;
  const yourSeat = view.yourSeat;
  if (!game || !yourSeat || game.phase !== "play" || view.claim) return [];
  const mine = view.seats[yourSeat];
  if (mine.kind === "human" && mine.standIn !== undefined) return [];
  return seatOrder.filter((seat) => cardDecider(game, view.seats, seat) === yourSeat);
}

/**
 * Whether `yourSeat` has a call or card the service would let them take back: their most recent decision,
 * with only bots (or stand-ins) acting since. Mirrors the service's rule so the button is enabled only when it works.
 */
function canTakeBack(game: PublicGame, seats: TableViewData["seats"], yourSeat: Seat, auctionLocked: boolean): boolean {
  const mine = seats[yourSeat];
  if (!isLive(game) || (mine.kind === "human" && mine.standIn !== undefined)) return false;
  const deciders = [
    ...(auctionLocked ? [] : game.auction.map((call) => call.seat)),
    ...[...game.completedTricks.flat(), ...game.currentTrick].map((play) => cardDecider(game, seats, play.seat))
  ];
  for (const decider of deciders.reverse()) {
    if (decider === yourSeat) return true;
    const info = seats[decider];
    if (info.kind === "human" && info.standIn === undefined) return false;
  }
  return false;
}

/** Adds the finished hand to the device's hand history unless a hand with its id is already there. */
function saveToHistory(storage: StorageLike, view: TableViewData, account?: AccountSession): SavedHand | undefined {
  try {
    const data = loadSoloData(storage);
    const id = `online-${view.id}-${view.handNumber}`;
    const existing = data.completedHands.find((hand) => hand.id === id && hand.onlineHistory?.ownerPlayerId === account?.playerId);
    if (existing) {
      if (view.invalidation?.invalidated && !existing.pbnMetadata?.invalidated) {
        const updated = { ...existing, pbnMetadata: { ...existing.pbnMetadata, invalidated: true } };
        saveSoloData(storage, { ...data, completedHands: data.completedHands.map((hand) => hand.id === id ? updated : hand) });
        return updated;
      }
      return existing;
    }
    const hand = savedHandFrom(view, id, new Date().toISOString());
    if (!hand) return;
    // Named after the viewer's dealt cards (South's for someone not seated).
    const name = createHandName(hand.game.initialDeal[view.yourSeat ?? "south"], new Set(data.completedHands.map(savedHandName)));
    const saved: SavedHand = { ...hand, name, ...(view.yourSeat ? { playerSeat: view.yourSeat } : {}), ...(view.replay?.record ? { record: view.replay.record } : {}), ...(account ? { onlineHistory: { source: "user-imported", competitive: false, ownerPlayerId: account.playerId } } : {}) };
    saveSoloData(storage, { ...data, completedHands: retainHandHistory([saved, ...data.completedHands]) });
    return saved;
  } catch {
    // Storage is full or unavailable: the hand is simply not kept.
  }
}

/**
 * Counts a finished hand towards the player's results with and against the named bots at the table, once: a hand already
 * counted (this view arriving again, or the table reopened) is left as it is. Returns the result when it is new.
 */
function recordOnlineResult(storage: StorageLike, view: TableViewData, saved: SavedHand, own: readonly OwnCharacter[] = []): PartnerResult | undefined {
  if (!view.yourSeat || loadPartnerResults(storage).some((result) => result.handId === saved.id)) return undefined;
  const result = partnerResultOf(saved.id, saved.game, view.yourSeat, onlineCast(view.seats, view.yourSeat, own), { online: true, at: Date.now() }, own);
  if (result) recordPartnerResult(storage, result);
  return result;
}

/** Whether the view is the viewer's own replay of the finished hand, rather than the table's hand. */
const isOwnReplay = (view: TableViewData | undefined): boolean => !!view?.playAgain && view.playAgain.by.seat === view.yourSeat;

type Hold = { handNumber: number; cards: readonly TrickCard[] };
function finishedResult(view: TableViewData) {
  const game = view.game;
  if (!view.revealed || view.handInProgress || !game || (game.phase !== "complete" && game.phase !== "passed-out")) return;
  const rubberHand = view.scoring === "rubber"
    ? view.rubber?.hands.find((hand) => hand.handId === view.rubber?.activeHandId) ?? null
    : undefined;
  return {
    handNumber: view.handNumber,
    deal: view.revealed,
    game: resultFields(game),
    rubberHand,
    invalidated: view.invalidation?.invalidated || rubberHand?.invalidated
  };
}

type Received = { view?: TableViewData; hold?: Hold | undefined; lastResult?: ReturnType<typeof finishedResult>;
  /** The table's finished hand, while the view is the viewer's own replay of it. */
  replayed?: ReturnType<typeof finishedResult> };

function PreviousResult({ result, status, onClose }: {
  result: NonNullable<Received["lastResult"]>;
  status: string;
  onClose(): void;
}) {
  const preview = usePreviewMode();
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropDismiss(onClose);
  useEffect(() => {
    const node = dialog.current!;
    const menu = document.querySelector<HTMLElement>(".game-menu summary");
    if (!preview && node.showModal) node.showModal();
    else node.setAttribute("open", "");
    node.querySelector("button")?.focus();
    return () => { node.close?.(); menu?.focus(); };
  }, [preview]);
  const hand = result.rubberHand;
  return <dialog ref={dialog} className="about-dialog previous-result" aria-label="Previous result"
    onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); onClose(); } }}
    onCancel={onClose} {...backdrop}>
    <p className="about-version">Previous result · Hand {result.handNumber}</p>
    <HandResultSummary game={result.game} rubberHand={hand} />
    {result.invalidated ? <strong>Invalidated</strong> : hand ?
      <p>NS +{hand.above.NS + hand.below.NS} · EW +{hand.above.EW + hand.below.EW}</p> : null}
    <div className="previous-deal">
      {seatOrder.map(seat => {
        const cards = sortHand(result.deal[seat]);
        return <section key={seat} aria-label={seatNames[seat]}>
          <strong>{seatNames[seat]} · {highCardPoints(cards)} HCP</strong>
          {(["spades", "hearts", "diamonds", "clubs"] as const).map(suit => {
            const holding = cards.filter(card => card.suit === suit);
            return <div key={suit}>
              <span className={suit}>{suitSymbols[suit]}</span>
              {holding.length ? holding.map(card =>
                <span key={card.rank} title={cardLabel(card)}>{card.rank === "T" ? "10" : card.rank}</span>
              ) : "—"}
            </div>;
          })}
        </section>;
      })}
    </div>
    <p role="status">Live table · {status}</p>
    <button type="button" className="primary-button" onClick={onClose}>Back to the table</button>
  </dialog>;
}

/**
 * The hold that goes with an incoming view, worked out in the same update that stores the view so the
 * completed trick is on screen in the very first render of that view: a new hold when the view completes
 * a trick, none in a new hand, otherwise the current one until its timer ends it.
 */
function receive(previous: Received, view: TableViewData): Received {
  const before = previous.view;
  if (!before || before.id !== view.id) return { view };
  // Capture only the final revision at the deal boundary, after any corrections or take-backs.
  if (before.handNumber !== view.handNumber) {
    return { view, lastResult: before.handNumber + 1 !== view.handNumber ? undefined : isOwnReplay(before) ? previous.replayed : finishedResult(before) };
  }
  // Going into a replay or back out of it moves to another hand, so no trick was completed between the two.
  if (isOwnReplay(before) !== isOwnReplay(view)) {
    return { view, lastResult: previous.lastResult, replayed: isOwnReplay(view) ? finishedResult(before) : undefined };
  }
  const completed = view.game?.completedTricks ?? [];
  if (completed.length > (before.game?.completedTricks.length ?? 0)) return { ...previous, view, hold: { handNumber: view.handNumber, cards: completed.at(-1) ?? [] } };
  return { ...previous, view };
}

function biddingSkill(info: SeatInfo) {
  return info.kind === "bot" ? info.skill : info.kind === "human" && info.standIn ? info.standIn : "expert";
}

/**
 * Whether a seat and its partner play key-card Blackwood: two Expert bots, or a person and an Expert bot, as the
 * service's bots do (`chooseBotAction`). Two people keep plain Blackwood.
 */
function keyCardPair(view: TableViewData, seat: Seat): boolean {
  const pair = [view.seats[seat], view.seats[partnerOf(seat)]];
  return pair.some((info) => info.kind === "bot") && pair.every((info) => biddingSkill(info) === "expert");
}

function publicPlayContext(game: PublicGame): PlayContext {
  const seat = game.currentActor;
  const contract = game.contract;
  const visibleSeat = contract
    ? seat === partnerOf(contract.declarer) ? contract.declarer : partnerOf(contract.declarer)
    : undefined;
  const dummyVisible = game.currentTrick.length > 0 || game.completedTricks.length > 0;
  const visibleHand = dummyVisible && visibleSeat && game.hands[visibleSeat].length ? game.hands[visibleSeat] : undefined;
  return {
    seat,
    hand: game.hands[seat],
    auction: game.auction,
    currentTrick: game.currentTrick,
    ...(game.currentTrick[0] ? { ledSuit: game.currentTrick[0].card.suit } : {}),
    ...(contract?.strain !== "notrump" && contract ? { trump: contract.strain } : {}),
    ...(contract ? { declarer: contract.declarer } : {}),
    ...(visibleHand ? { visibleHand } : {}),
    played: game.completedTricks.flatMap((trick) => trick.map(({ card }) => card)),
    tricks: game.completedTricks,
    ...(contract ? { contract } : {}),
    dealer: game.dealer,
    vulnerability: game.vulnerability
  };
}

export function OnlineTable({ storage, onLeave, ...props }: OnlineTableProps) {
  const [identity, setIdentity] = useState<Identity | undefined>(() => loadIdentity(storage));
  const [account, setAccount] = useState<AccountSession | null | undefined>(() => props.observer ? null : props.account);
  useEffect(() => {
    let active = true;
    if (props.observer) { setAccount(null); return () => { active = false; }; }
    if (props.account !== undefined) { setAccount(props.account); return; }
    void currentAccount().then(session => { if (active) setAccount(session); }).catch(() => { if (active) setAccount(null); });
    return () => { active = false; };
  }, [props.account, props.observer]);
  useEffect(() => {
    if (!props.observer && account) void syncOnlineHands(storage, account).then(() => syncBotResults(storage, account)).catch(() => {});
  }, [storage, account, props.observer]);
  if (!props.observer && !identity && !account) return <NameGate storage={storage} onSaved={setIdentity} secondary={{ label: "Back to lobby", onClick: onLeave }} />;
  if (!props.observer && account === undefined) return <main className="app-shell"><p role="status">Restoring your session…</p></main>;
  return <ConnectedTable {...props} storage={storage} onLeave={onLeave} {...(props.observer ? {} : { identity: account ?? identity! })} observer={props.observer === true} />;
}

function ConnectedTable({ baseUrl, tableId, storage, onLeave, identity, observer = false, benchmarkAdmin = benchmarkAdminApi, connect = defaultConnect, menuOpen = false, initialSettingsOpen = false, rubberOpen = false, initialReviewAt, initialQueued, initialSelectedCall, previewCall, checkBen }: Omit<OnlineTableProps, "observer"> & { identity?: Identity | AccountSession; observer?: boolean }) {
  const preview = usePreviewMode();
  const accountIdentity = identity && "playerId" in identity ? identity : undefined;
  const playerId = accountIdentity?.playerId;
  const [ownCharacters, setOwnCharacters] = useState<readonly OwnCharacter[]>(() => charactersFor(loadOwnCharacters(storage), playerId));
  const [charactersSyncedFor, setCharactersSyncedFor] = useState<string>();
  useEffect(() => {
    let active = true;
    const reload = () => { if (active) setOwnCharacters(charactersFor(loadOwnCharacters(storage), playerId)); };
    reload();
    if (accountIdentity) {
      setCharactersSyncedFor(undefined);
      const synced = () => { reload(); if (active) setCharactersSyncedFor(accountIdentity.playerId); };
      void syncCharacters(storage, accountIdentity).then(synced).catch(synced);
    }
    return () => { active = false; };
  }, [storage, accountIdentity]);
  const [benOffered, setBenOffered] = useState(false);
  useEffect(() => {
    if (!playerId && !checkBen) return;
    let active = true;
    void (checkBen ?? (() => benAvailable(baseUrl)))().then((found) => { if (active) setBenOffered(found); });
    return () => { active = false; };
  }, [baseUrl, playerId, checkBen]);
  const charactersReady = playerId === undefined || charactersSyncedFor === playerId;
  const [reviewAt, setReviewAt] = useState(initialReviewAt);
  const [{ view, hold, lastResult }, setReceived] = useState<Received>({});
  const [rubberVictoryVisible, setRubberVictoryVisible] = useState(false);
  const rubberVictoryDismissedFor = useRef<string | undefined>(undefined);
  const victorySummary = view?.scoring === "rubber" ? summarizeRubber(view.rubber ?? emptyRubber()) : undefined;
  const rubberVictorySide = victorySummary && victorySummary.wonOn === view?.rubber?.activeHandId ? victorySummary.winner : undefined;
  useEffect(() => {
    const hand = view?.game?.phase === "complete" && !view.handInProgress && rubberVictorySide ? view.rubber?.activeHandId : undefined;
    if (!hand || !rubberVictorySide) {
      setRubberVictoryVisible(false);
      return;
    }
    const key = `${hand}:${rubberVictorySide}`;
    if (rubberVictoryDismissedFor.current === key) return;
    setRubberVictoryVisible(true);
    const timer = window.setTimeout(() => {
      rubberVictoryDismissedFor.current = key;
      setRubberVictoryVisible(false);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [view?.game?.phase, view?.handInProgress, view?.rubber?.activeHandId, rubberVictorySide]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [notice, setNotice] = useState<{ text: string }>();
  const [fullscreen, toggleFullscreen] = useFullscreen(() => setNotice({ text: "Full screen is not available here." }));
  // A hand dealt while the table is open is shuffled and dealt on the felt first.
  const dealing = useDealAnimation(view?.game && view.handInProgress ? `${view.id}:${view.handNumber}${isOwnReplay(view) ? ":replay" : ""}` : undefined, view !== undefined);
  // True from sending a call or card until the service answers with any view or refusal.
  const [waiting, setWaiting] = useState(false);
  const [lastTrickOpen, setLastTrickOpen] = useState(false);
  const [auctionShown, setAuctionShown] = useState(false);
  const [turn, setTurn] = useState<{ key: string; since: number }>();
  const [idleTurn, setIdleTurn] = useState<string>();
  const [copyNote, setCopyNote] = useState<string>();
  const [hintsOn, setHintsOn] = useState(() => {
    try { return storage.getItem(HINTS_STORAGE_KEY) === "on"; } catch { return false; }
  });
  const hintsPreference = useRef(hintsOn);
  const [bidHint, setBidHint] = useState<{ view: TableViewData; bid: Bid; reason: string }>();
  const [playHint, setPlayHint] = useState<{ view: TableViewData; cardIds: ReadonlySet<string>; reason: string }>();
  // True from asking to leave the seat until the service confirms it (a view without a seat) or refuses.
  const [leaving, setLeaving] = useState(false);
  const [explainedCall, setExplainedCall] = useState<{ handNumber: number; auctionLength: number; index: number }>();
  const connection = useRef<TableConnection | undefined>(undefined);
  const { call, callView } = useTableCall((message) => connection.current?.send(message), storage, previewCall?.call);
  const previousHand = useRef<string | undefined>(undefined);
  /** The finished hand last sent to the account. */
  const uploaded = useRef<string | undefined>(undefined);
  /** The result screen's Replay dialog is open, which someone else's replay must not close. */
  const [replayDialogOpen, setReplayDialogOpen] = useState(false);
  /** The hand whose replay by someone else the viewer has stopped watching. */
  const [unwatched, setUnwatched] = useState<string>();
  const [forcedPlayOn] = useState(() => forcedPlayEnabled(storage));
  const [handLayout, setHandLayout] = useState(() => loadHandLayout(storage));
  const [confirmCallsOn, setConfirmCallsOn] = useState(() => loadConfirmCalls(storage));
  const [biddingHistoryOrder, setBiddingHistoryOrder] = useState(() => loadBiddingHistoryOrder(storage));
  const [settingsOpen, setSettingsOpen] = useState(initialSettingsOpen);
  const settingsItem: GameMenuItem = { id: "settings", label: "Settings", onSelect: () => setSettingsOpen(true) };
  // A take-back is on its way; the view it brings is remembered so a forced card there waits for the player.
  const takeBackSent = useRef(false);
  const [takenBackTo, setTakenBackTo] = useState<number>();
  // A card picked before the viewer's turn, sent for them when it comes.
  const [queued, setQueued] = useState<QueuedCard | undefined>(initialQueued);
  // The hand and action count of the last view: a lower count in the same hand is a take-back, by anyone.
  const lastActions = useRef<{ handNumber: string; count: number } | undefined>(undefined);
  // Tie open panels to the current revision so they close when play moves on.
  const [askingAt, setAskingAt] = useState<{ revision: number; play?: TrickCard }>();
  const [dismissedAt, setDismissedAt] = useState<number>();
  const asking = !!view && (askingAt?.revision === view.revision || (!!view.agreement && dismissedAt !== view.revision &&
    (!view.agreement.answer || view.agreement.asker === view.yourSeat)));
  const [claimPickedAt, setClaimPickedAt] = useState<number>();
  // The hand during or after which the viewer opened the seating screen from the game menu; a new deal brings the table back.
  const [seatingAt, setSeatingAt] = useState<number>();
  const [rubberShown, setRubberShown] = useState(rubberOpen);
  const [feedbackDiagnostics, setFeedbackDiagnostics] = useState<FeedbackDiagnostics>();
  const [feedbackScreenshot, setFeedbackScreenshot] = useState<string>();
  const [feedbackReady, setFeedbackReady] = useState(false);
  // The finished hand whose result card the player closed to look at the cards.
  const [closedResult, setClosedResult] = useState<number | undefined>(undefined);
  const queueOwners = view ? queueOwnerSeats(view) : [];
  const activeQueued = queued && view?.game && queueOwners.includes(queued.seat) && queueStillValid(view.game, queued, String(view.handNumber), !!view.claim) ? queued : undefined;

  const openFeedback = () => {
    if (!view) return;
    setFeedbackDiagnostics(onlineFeedbackDiagnostics(view));
    setFeedbackScreenshot(undefined);
    setFeedbackReady(false);
    void captureTableScreenshot().then((screenshot) => {
      setFeedbackScreenshot(screenshot);
      setFeedbackReady(true);
    });
  };
  const closeFeedback = () => { setFeedbackReady(false); setFeedbackDiagnostics(undefined); setFeedbackScreenshot(undefined); };
  const feedbackDialog = feedbackReady && feedbackDiagnostics
    ? <FeedbackDialog baseUrl={baseUrl} diagnostics={feedbackDiagnostics}
      {...(feedbackScreenshot ? { screenshot: feedbackScreenshot } : {})} onClose={closeFeedback} />
    : null;

  useEffect(() => {
    let syncedSeat: Seat | undefined;
    const handlers = {
      onView: (next: TableViewData) => {
        // A take-back by anyone clears the queue: the card was picked for a position that no longer exists.
        const count = actionCount(next.game);
        const previousActions = lastActions.current;
        const handNumber = `${next.handNumber}${isOwnReplay(next) ? ":replay" : ""}`;
        if (previousActions && previousActions.handNumber !== handNumber) setQueued(undefined);
        if (previousActions?.handNumber === handNumber && count < previousActions.count) setQueued(undefined);
        if (previousActions?.handNumber === handNumber && count > previousActions.count && hintsPreference.current) {
          saveHints(false);
        }
        lastActions.current = { handNumber, count };
        // Publish the saved preference once on seating or reconnect, never echo broadcasts.
        const mine = next.yourSeat && next.seats[next.yourSeat];
        if (!mine || mine.kind !== "human" || mine.standIn) {
          syncedSeat = undefined;
        } else if (next.yourSeat !== syncedSeat) {
          syncedSeat = next.yourSeat;
          if (!!mine.hints !== hintsPreference.current) {
            connection.current?.send({ type: "setHints", enabled: hintsPreference.current });
          }
        }
        setReceived((previous) => receive(previous, next));
        setWaiting(false);
        if (takeBackSent.current) { takeBackSent.current = false; setTakenBackTo(next.revision); }
      },
      onRefused: (reason: RefusalReason) => {
        takeBackSent.current = false;
        setWaiting(false);
        setLeaving(false);
        const text = refusalText(reason);
        setNotice(text === undefined ? undefined : { text });
      },
      onStatus: (next: ConnectionStatus) => {
        setStatus(next);
        if (next === "open" || next === "connecting" || next === "reconnecting") call.connected(next === "open");
        else call.reset();
        // Dropped on any break in the connection: the table may have moved on while this client was away.
        if (next !== "open") { syncedSeat = undefined; setQueued(undefined); }
      },
      onCall: call.receive.bind(call)
    };
    const current = observer
      ? connect({ baseUrl, tableId, observer: true, ...handlers })
      : connect({ baseUrl, tableId, identity: identity!, ...handlers });
    connection.current = current;
    return () => { call.reset(); current.close(); if (connection.current === current) connection.current = undefined; };
  }, [baseUrl, tableId, identity, observer, connect, call]);

  // Only ending the hold is timed; starting it happens with the view (see `receive`).
  useEffect(() => {
    if (!hold) return;
    const timer = setTimeout(() => setReceived((current) => current.hold === hold ? { ...current, hold: undefined } : current), TRICK_HOLD_MS);
    return () => clearTimeout(timer);
  }, [hold]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice((current) => current === notice ? undefined : current), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // Per view: reset per-hand display state, note when the turn changed, and keep a finished hand.
  useEffect(() => {
    if (!view) return;
    const game = view.game;
    const shownHand = `${view.handNumber}${isOwnReplay(view) ? ":replay" : ""}`;
    if (previousHand.current !== shownHand) {
      previousHand.current = shownHand;
      setLastTrickOpen(false);
      setAuctionShown(false);
      setNotice(undefined);
    }
    if (game && game.currentTrick.length > 0) setLastTrickOpen(false);

    // The host's two-minute clock starts when this client first sees the turn, not when the service began it.
    const key = game && isLive(game) ? `${view.handNumber}:${deciderOf(game, view.seats)}:${game.auction.length + game.completedTricks.length * 4 + game.currentTrick.length}` : undefined;
    setTurn((known) => key === undefined ? undefined : known?.key === key ? known : { key, since: Date.now() });

    if (!observer && !isOwnReplay(view) && view.revealed && game?.phase === "complete") {
      const account = identity && "playerId" in identity ? identity : undefined;
      const saved = saveToHistory(storage, view, account);
      // Once per hand and account: every call and card of a replay brings the finished hand again.
      const upload = `${view.id}:${view.handNumber}:${!!view.invalidation?.invalidated}:${account?.playerId}`;
      if (saved && account && uploaded.current !== upload) {
        uploaded.current = upload;
        void uploadOnlineHand(storage, account, saved).catch(() => {
          uploaded.current = undefined;
          setNotice({ text: "Online history could not sync. This hand is saved locally; reopen Recent hands to retry." });
        });
      }
    }
  }, [view, storage, identity, observer]);

  useEffect(() => {
    const game = view?.game;
    if (observer || !charactersReady || !view?.revealed || isOwnReplay(view) || game?.phase !== "complete") return;
    const account = identity && "playerId" in identity ? identity : undefined;
    const saved = saveToHistory(storage, view, account);
    const result = saved ? recordOnlineResult(storage, view, saved, ownCharacters) : undefined;
    if (result && account) void uploadBotResult(storage, account, result).catch(() => {});
  }, [view, storage, identity, observer, ownCharacters, charactersReady]);

  useEffect(() => {
    if (!turn) return;
    const timer = setTimeout(() => setIdleTurn(turn.key), Math.max(0, turn.since + IDLE_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [turn]);

  useEffect(() => {
    if (leaving && view && !view.yourSeat) onLeave();
  }, [leaving, view, onLeave]);

  function saveHints(next: boolean) {
    hintsPreference.current = next;
    setHintsOn(next);
    try { storage.setItem(HINTS_STORAGE_KEY, next ? "on" : "off"); } catch { /* Hints remain available for this visit. */ }
  }

  const toggleHints = () => {
    const next = !hintsPreference.current;
    saveHints(next);
    if (next && view?.scoring === "rubber") setNotice({ text: "Two hinted choices per deal are free. Frequent Hints can reduce your rating weight." });
    if (status === "open" && view?.yourSeat) connection.current?.send({ type: "setHints", enabled: next });
  };

  useEffect(() => {
    if (!view?.game || !view.yourSeat || !hintsOn || !isLive(view.game)) return;
    const game = view.game;
    const seat = game.currentActor;
    const seatInfo = view.seats[view.yourSeat];
    const hasStandIn = seatInfo.kind === "human" && seatInfo.standIn !== undefined;
    const canHint = !hasStandIn && deciderOf(game, view.seats) === view.yourSeat;
    if (!canHint) return;
    let cancelled = false;
    const request = new AbortController();
    const useBen = !preview && view.mode !== "minibridge" && Object.values(view.seats).some(info => info.kind === "bot" && info.ben);
    const source = hintSource(useBen, view.style, request.signal);
    const failed = () => { if (!cancelled) setNotice({ text: "Unable to get a hint. Please try again." }); };
    if (game.phase === "auction") {
      source.bid([game.hands[seat], game.auction, seat, game.vulnerability], () =>
        suggestBid(game.hands[seat], game.auction, seat, view.style, biddingSkill(view.seats[partnerOf(seat)]), keyCardPair(view, seat), {})).then((suggestion) => {
        if (!cancelled && isCallAvailable(game, suggestion.bid)) setBidHint({ view, ...suggestion });
      }).catch(failed);
    } else if (game.phase === "play") {
      const context = publicPlayContext(game);
      source.play(context, () => suggestPlay(context, { style: view.style, ...ONLINE_BOT })).then(({ card, reason }) => {
        if (!cancelled) setPlayHint({ view, cardIds: new Set([cardId(card)]), reason });
      }).catch(failed);
    }
    return () => { cancelled = true; request.abort(); };
  }, [view, hintsOn, preview]);

  // A card the player must play (the only legal one) is sent for them after a short pause.
  const holdingNow = hold !== undefined && hold.handNumber === view?.handNumber;
  useEffect(() => {
    const game = view?.game;
    if (!forcedPlayOn || !game || !view.yourSeat || game.phase !== "play" || view.claim || waiting || status !== "open" || holdingNow) return;
    // Not while the claim picker is open: the player is deciding whether to play on at all.
    if (asking || view.revision === takenBackTo || view.revision === claimPickedAt) return;
    const mine = view.seats[view.yourSeat];
    if ((mine.kind === "human" && mine.standIn !== undefined) || deciderOf(game, view.seats) !== view.yourSeat) return;
    const card = forcedCard(game);
    if (!card) return;
    const timer = setTimeout(() => {
      setWaiting(true);
      setNotice(undefined);
      connection.current?.send({ type: "act", handNumber: view.handNumber, revision: view.revision, action: { type: "play", seat: game.currentActor, card } });
    }, FORCED_PLAY_MS);
    return () => clearTimeout(timer);
  }, [view, waiting, status, holdingNow, forcedPlayOn, takenBackTo, claimPickedAt, asking]);

  useEffect(() => {
    if (view && queued && !activeQueued) setQueued(undefined);
  }, [view, queued, activeQueued]);

  // The queued card is sent like a forced one, after the same pause. A forced card is that same card, so when the
  // forced-card effect sends this turn's card, this one stays out of it.
  useEffect(() => {
    const game = view?.game;
    if (!activeQueued || !game || !view.yourSeat || game.phase !== "play" || waiting || status !== "open" || holdingNow) return;
    const mine = view.seats[view.yourSeat];
    if ((mine.kind === "human" && mine.standIn !== undefined) || deciderOf(game, view.seats) !== view.yourSeat) return;
    if (asking || view.revision === claimPickedAt || (forcedPlayOn && view.revision !== takenBackTo && forcedCard(game))) return;
    const card = queuedPlay(game, activeQueued, game.currentActor);
    if (!card) return;
    const timer = setTimeout(() => {
      setWaiting(true);
      setNotice(undefined);
      connection.current?.send({ type: "act", handNumber: view.handNumber, revision: view.revision, action: { type: "play", seat: game.currentActor, card } });
    }, FORCED_PLAY_MS);
    return () => clearTimeout(timer);
  }, [view, waiting, status, holdingNow, forcedPlayOn, takenBackTo, activeQueued, claimPickedAt, asking]);

  useEffect(() => {
    setExplainedCall((shown) => shown && (shown.handNumber !== view?.handNumber || shown.auctionLength !== view?.game?.auction.length) ? undefined : shown);
  }, [view?.handNumber, view?.game?.auction.length]);

  useDismiss(explainedCall !== undefined, (target) => !!target.closest(".seat-auction-call, .call-meaning"), () => setExplainedCall(undefined));

  const send = (message: Outgoing) => {
    setNotice(undefined);
    connection.current?.send(message);
  };

  const settingsDialog = settingsOpen ? <div className="about-backdrop" onClick={() => setSettingsOpen(false)}>
    <section className="about-dialog menu-dialog" role="dialog" aria-modal="true" aria-label="Settings" onClick={(event) => event.stopPropagation()}>
      <h2>Settings</h2>
      <section className="menu-settings" aria-label="User settings">
        {view?.scoring === "rubber" && <LimitSettings key={JSON.stringify([view.maxHands, view.limitVote?.id, view.handNumber, victorySummary?.wonOn])} view={view} send={send} />}
        <UserPreferences handLayout={handLayout} onHandLayout={(next) => { setHandLayout(next); saveHandLayout(storage, next); }}
          oneTap={!confirmCallsOn} onOneTap={(oneTap) => { const next = !oneTap; setConfirmCallsOn(next); saveConfirmCalls(storage, next); }}
          biddingHistoryOrder={biddingHistoryOrder} onBiddingHistoryOrder={(next: BiddingHistoryOrder) => { setBiddingHistoryOrder(next); saveBiddingHistoryOrder(storage, next); }} />
      </section>
      <button className="primary-button" type="button" autoFocus onClick={() => setSettingsOpen(false)}>Close</button>
    </section>
  </div> : null;

  const someoneElse = !!view && seatOrder.some((seat) => seat !== view.yourSeat && view.seats[seat].kind === "human");
  const callControls = <CallControls call={call} view={callView} canJoin={!!view?.yourSeat && (someoneElse || callView.people.length > 0)} initialMenuOpen={previewCall?.menuOpen ?? false} />;
  const callCheck = <CallCheck call={call} view={callView} />;

  const backButton = <button className="secondary-button" type="button" onClick={onLeave}>Back to lobby</button>;
  const statusLine = <>
    {view ? <SeatSwapStatus view={view} send={send} /> : null}
    {view?.limitVote && !view.limitVote.voted && !settingsOpen ? <button type="button" className="online-status" onClick={() => setSettingsOpen(true)}>Review hand limit proposal</button> : null}
    {status === "reconnecting" ? <p className="online-status" role="status">Reconnecting…</p> : null}
    {status === "reload" ? <div className="online-status" role="status">
      <span>ContractPlay was updated. Reload to keep playing.</span>
      <button className="primary-button" type="button" onClick={() => location.reload()}>Reload</button>
    </div> : null}
    {notice ? <p className="error-message" role="alert">{notice.text}</p> : null}
  </>;

  if (status === "account-changed") {
    return <main className="app-shell"><section className="empty-table lobby" aria-label="Account changed">
      <div className="lobby-panel"><p>Your signed-in account changed or signed out in another tab. Return to the lobby to reconnect with your current account.</p>{backButton}</div>
    </section></main>;
  }
  if (status === "identity-conflict") {
    return <main className="app-shell"><section className="empty-table lobby" aria-label="Account seat conflict">
      <div className="lobby-panel"><p>This account is linked to multiple seats at this table. Ask the host to free the extra seat between hands, then reopen the table.</p>{backButton}</div>
    </section></main>;
  }
  if (status === "gone") {
    return <main className="app-shell"><section className="empty-table lobby" aria-label="Table closed">
      <div className="lobby-panel"><p>This table no longer exists.</p>{backButton}</div>
    </section></main>;
  }
  if (observer && status === "refused") {
    return <main className="app-shell"><section className="empty-table lobby" aria-label="Sign-in required to watch">
      <div className="lobby-panel"><p>Sign in before watching bot benchmark tables.</p>{backButton}</div>
    </section></main>;
  }
  if (!view) {
    return <main className="app-shell"><section className="empty-table lobby" aria-label="Joining the table">
      <div className="lobby-panel"><p className="quiet-copy">Connecting…</p>{backButton}</div>
      {statusLine}
    </section></main>;
  }

  if (observer) return <ObserverTable tableId={tableId} benchmarkAdmin={benchmarkAdmin} view={view} onLeave={onLeave} status={status} />;

  // A rubber table scores the rubber in play (or the one just won, until the next deal); older tables keep running totals.
  const ownReplay = isOwnReplay(view);
  const replayLine = ownReplay ? <p className="replay-notice" role="status">Replay · does not count toward your scores</p> : view.replay ? <p className="replay-notice" role="status">{replayNotice(view.replay.firstPlayedAt, false)}</p> : null;
  const rubberSummary = view.scoring === "rubber" ? summarizeRubber(view.rubber ?? emptyRubber()) : undefined;
  const score = rubberSummary ? { ns: rubberSummary.totals.NS, ew: rubberSummary.totals.EW } : view.totals;
  const totals = `${rubberSummary ? "Rubber: " : ""}NS ${score.ns} · EW ${score.ew}`;
  const rubberItem: GameMenuItem[] = rubberSummary
    ? [{ id: "rubber", label: "Scores", title: "The rubber scorecard: above and below the line, games, totals, and the last hand's points", onSelect: () => setRubberShown(true) }]
    : [];
  // The scorecard heads each column with the partnership's players; a passed-out hand just ended scores nothing.
  const sideNames = playerSideNames((seat) => { const info = view.seats[seat]; return info.kind === "human" ? info.name : info.kind === "bot" ? botName(info) : undefined; });
  const rubberVictoryNames = rubberVictorySide ? sideNames[rubberVictorySide].heading : "";
  const handLabel = rubberSummary && view.rubber ? rubberHandLabel(view.rubber) : undefined;
  const cardHands = rubberSummary ? handsOnCard(view.rubber ?? emptyRubber(), rubberSummary) : [];
  const justPassedOut = !view.handInProgress && view.game?.phase === "passed-out";
  const scorecard = (actions?: React.ReactNode) => rubberSummary
    ? <Scorecard summary={rubberSummary} hands={cardHands} names={sideNames} passedOut={justPassedOut} actions={actions} />
    : null;
  const rubberDialog = rubberSummary && rubberShown ? <div className="about-backdrop" onClick={() => setRubberShown(false)}>
    <section className="about-dialog menu-dialog" role="dialog" aria-modal="true" aria-label="Scores" onClick={(event) => event.stopPropagation()}>
      <h2>Scores</h2>
      <section className="rubber-menu" aria-label="Rubber">{scorecard()}</section>
      <button className="primary-button" type="button" autoFocus onClick={() => setRubberShown(false)}>Close</button>
    </section>
  </div> : null;
  // This hand's line on the rubber scoresheet, once it is scored.
  const rubberHand = view.rubber?.hands.find((hand) => hand.handId === view.rubber?.activeHandId);
  const yourSeat = view.yourSeat;
  const game = view.game;
  const holding = hold !== undefined && hold.handNumber === view.handNumber;

  // Clicking a call at the table, live or on the finished deal, explains it at the caller's skill (expert for a person).
  const explainCallFor = (game: PublicGame) => {
    const shown = explainedCall?.handNumber === view.handNumber && explainedCall.auctionLength === game.auction.length ? explainedCall.index : undefined;
    return {
      shown,
      onToggle: (index: number) => setExplainedCall(shown === index ? undefined : { handNumber: view.handNumber, auctionLength: game.auction.length, index }),
      text: (index: number) => {
        const seat = game.auction[index]!.seat;
        return explainBid(game.auction, index, view.style, biddingSkill(view.seats[seat]), biddingSkill(view.seats[partnerOf(seat)]), keyCardPair(view, seat));
      }
    };
  };

  const openSeating = () => setSeatingAt(view.handNumber);
  const seatingItem: GameMenuItem = { id: "seating", label: yourSeat ? "Seating" : "Take a seat", onSelect: openSeating,
    title: yourSeat ? "See the seats; change seats, bots, and skill levels between hands" : "Choose a seat for the next deal" };
  const seatingOpen = seatingAt === view.handNumber;

  // Someone else plays the finished hand again: the others watch it, and can go back to the result.
  // (Bots hold the other seats in the player's own view of a replay, where only the next deal tells of other people.)
  const others = [...seatOrder.filter((seat) => view.seats[seat].kind === "human"), ...(view.nextHand?.ready ?? []), ...(view.nextHand?.waitingOn ?? [])].some((seat) => seat !== yourSeat);
  const watchKey = view.playAgain ? `${view.handNumber}:${view.playAgain.by.seat}` : undefined;
  if (view.playAgain?.watch && watchKey !== unwatched && !seatingOpen && !replayDialogOpen) {
    return <WatchedReplay view={view} by={view.playAgain.by} watch={view.playAgain.watch} bottomSeat={yourSeat ?? "south"} handLayout={handLayout}
      onResult={() => setUnwatched(watchKey)} next={<DealButton view={view} newRubber={!!rubberSummary?.wonOn} className="secondary-button" send={send} />}
      callView={callView} overlay={<>{callControls}{callCheck}{settingsDialog}{statusLine}</>} />;
  }

  if (yourSeat && game && (isLive(game) || holding) && !seatingOpen) {
    const live = isLive(game);
    const mine = view.seats[yourSeat];
    const standIn = mine.kind === "human" && mine.standIn !== undefined;
    const decider = deciderOf(game, view.seats);
    const actingSeat = live && !standIn && decider === yourSeat ? game.currentActor : undefined;
    const canHintNow = live && !standIn && decider === yourSeat;
    const visibleBidHint = hintsOn && canHintNow && game.phase === "auction" && bidHint?.view === view ? bidHint : undefined;
    const visiblePlayHint = hintsOn && canHintNow && game.phase === "play" && playHint?.view === view ? playHint : undefined;
    const inputDisabled = waiting || status !== "open" || holding;
    const act = (action: GameAction) => {
      if (inputDisabled) return;
      setWaiting(true);
      send({ type: "act", handNumber: view.handNumber, revision: view.revision, action });
    };
    const canHandToBot = (seat: Seat): boolean => {
      const info = view.seats[seat];
      if (!live || seat === yourSeat || info.kind !== "human" || info.standIn !== undefined) return false;
      return info.away || (view.host === yourSeat && decider === seat && idleTurn === turn?.key);
    };
    const isHost = view.host === yourSeat;
    const pendingClaim = view.claim;
    const remaining = 13 - game.completedTricks.length;
    // The service allows one claim per side per trick, and clears `claimRejected` with the next card.
    const ownSideRejected = !!view.claimRejected && samePartnership(view.claimRejected.seat, yourSeat);
    const canClaim = actingSeat !== undefined && game.phase === "play" && !pendingClaim && !ownSideRejected;
    const pickingClaim = canClaim && claimPickedAt === view.revision;
    // The claimer is whoever decides for the claiming side's seat; the opponents asked to answer are in `waitingOn`.
    const isClaimer = !!pendingClaim && cardDecider(game, view.seats, pendingClaim.seat) === yourSeat;
    const answeringClaim = !!pendingClaim && !standIn && pendingClaim.waitingOn.includes(yourSeat);
    const sendTableMessage = (message: Outgoing) => {
      if (inputDisabled) return;
      setWaiting(true);
      send(message);
    };
    const claimPanel = answeringClaim ? <ClaimPanel mode="answer" text={pendingClaimText(pendingClaim, remaining, false)}
      onAccept={() => sendTableMessage({ type: "answerClaim", accept: true, claimId: pendingClaim.madeAt })}
      onReject={() => sendTableMessage({ type: "answerClaim", accept: false, claimId: pendingClaim.madeAt })} />
      : pendingClaim ? <ClaimPanel mode="pending"
        text={`${pendingClaimText(pendingClaim, remaining, isClaimer)}. Waiting for ${pendingClaim.waitingOn.map((seat) => seatNames[seat]).join(", ")}`}
        {...(isClaimer ? { onWithdraw: () => sendTableMessage({ type: "withdrawClaim" }) } : {})} />
      : pickingClaim ? <ClaimPanel key={view.revision} mode="pick" remaining={remaining} onCancel={() => setClaimPickedAt(undefined)}
        onClaim={(tricks) => { setClaimPickedAt(undefined); sendTableMessage({ type: "claim", tricks }); }} />
      : null;
    const defenders = actingSeat && !pendingClaim ? explainableDefenders(game) : [];
    const replying = !standIn && view.agreement?.responder === yourSeat && !view.agreement.answer;
    const canAsk = defenders.length > 0 && !pickingClaim;
    // Declarer's button stays put, dimmed, while the defenders play.
    const showAgreements = replying || (live && !standIn && game.phase === "play" && !!game.contract &&
      cardDecider(game, view.seats, game.contract.declarer) === yourSeat && (game.completedTricks.length > 0 || game.currentTrick.length > 0));
    const selected = askingAt?.revision === view.revision ? askingAt.play : undefined;
    const selectCard = (play: TrickCard) => {
      const previous = view.agreement;
      if (previous?.card && cardId(previous.card) === cardId(play.card)) {
        setAskingAt({ revision: view.revision });
      } else if (botSeatsOf(view.seats).includes(partnerOf(play.seat))) {
        sendTableMessage({ type: "askAgreement", revision: view.revision, defender: play.seat, card: play.card });
      } else {
        setAskingAt({ revision: view.revision, play });
      }
    };
    const menuItems: GameMenuItem[] = [
      { id: "lobby", label: "Back to lobby", onSelect: onLeave, title: "Keep your seat and return to the lobby" },
      ...(canClaim && !pickingClaim ? [{ id: "claim", label: "Claim", disabled: inputDisabled,
        title: "Claim some or all of the remaining tricks", onSelect: () => setClaimPickedAt(view.revision) }] : []),
      ...(ownReplay ? [{ id: "stop-replay", label: "Stop replay", disabled: status !== "open", title: "Go back to the result of the hand", onSelect: () => send({ type: "stopPlayAgain" }) }] : []),
      ...rubberItem,
      ...(live && lastResult ? [{ id: "previous-result", label: "Previous result", onSelect: () => setReviewAt(view.handNumber) }] : []),
      { id: "feedback", label: "Feedback", title: "Report a bug or request an enhancement", onSelect: openFeedback },
      ...(ownReplay ? [] : [seatingItem]),
      ...(view.canProposeSwap ? [{ id: "swap-seats", label: "Swap seats with partner", disabled: status !== "open",
        title: "Ask your partner to trade seats and hands with you", onSelect: () => send({ type: "proposeSeatSwap" }) }] : []),
      settingsItem,
      ...(live && !standIn ? [{ id: "auto-play", label: "Auto play this hand", disabled: status !== "open",
        title: "A bot makes your calls and plays your cards until this hand ends, then you play again" + (view.scoring === "rubber" ? ". Above 5 HCP, AutoPlay can reduce a rating gain but not a loss." : ""), onSelect: () => {
          send({ type: "autoPlay" });
          if (view.scoring === "rubber" && highCardPoints([...game.hands[yourSeat], ...[...game.completedTricks.flat(), ...game.currentTrick].filter(p => p.seat === yourSeat).map(p => p.card)]) > 5) {
            setNotice({ text: "Above 5 HCP, an AutoPlay choice means this deal adds nothing to a rating gain. A loss still counts." });
          }
        } }] : []),
      ...(live && isHost ? [{ id: "cancel", label: "Cancel this hand", tone: "danger" as const, disabled: status !== "open",
        title: "Abandon the hand for everyone, unscored, and return to seating", onSelect: () => send({ type: "cancelHand" }) }] : []),
      { id: "leave", label: "Leave the table", tone: "danger", disabled: status !== "open" || leaving,
        title: live && !ownReplay ? "Give up your seat; a bot finishes the hand for you" : "Give up your seat and return to the lobby",
        onSelect: () => { setLeaving(true); send({ type: "leave" }); } }
    ];
    const displayedTrick = lastTrickOpen
      ? game.completedTricks.at(-1) ?? []
      : holding && game.currentTrick.length === 0
        ? hold.cards
        : game.currentTrick;
    const statusText = !live ? (game.phase === "complete" ? "Hand complete" : "Passed out")
      : actingSeat ? (game.phase === "auction" ? "Your call" : game.phase === "contract-choice" ? "Choose your contract" : actingSeat === yourSeat ? "Your play" : game.currentActor === game.contract?.declarer ? "Play declarer's hand" : "Play from dummy")
        : activeQueued ? `Queued: ${cardLabel(activeQueued.card)}`
        : `${seatNames[game.currentActor]} to ${game.phase === "auction" ? "bid" : game.phase === "contract-choice" ? "choose a contract" : "play"}`;

    return (
      <main className="app-shell">
        <div className={`game-layout ${game.phase === "auction" || game.phase === "contract-choice" ? "auction-layout" : "play-layout"}`}>
          <TableView
            boardLabel={handLabel}
            game={game}
            handLayout={handLayout}
            biddingHistoryOrder={biddingHistoryOrder}
            bottomSeat={bottomSeatFor(game, yourSeat, !!game.contract && cardDecider(game, view.seats, game.contract.declarer) === yourSeat)}
            actingSeat={actingSeat}
            dealing={dealing}
            displayedTrick={displayedTrick}
            agreementCards={canAsk && !inputDisabled && (!view.agreement || view.agreement.answer) ? { defenders, select: selectCard } : undefined}
            showCalls={game.phase !== "play" || auctionShown}
            onToggleCalls={setAuctionShown}
            lastTrickOpen={lastTrickOpen}
            onToggleLastTrick={setLastTrickOpen}
            cardsDisabled={inputDisabled || !!pendingClaim || pickingClaim}
            bidsDisabled={inputDisabled}
            queueSeats={actingSeat ? [] : queueOwners}
            queuedCard={activeQueued}
            onCancelQueue={() => setQueued(undefined)}
            onQueue={(seat, card) => setQueued((current) => current?.seat === seat && cardId(current.card) === cardId(card) ? undefined : { handKey: String(view.handNumber), seat, card })}
            statusText={statusText}
            ariaLabel={`Bridge table ${view.name}`}
            mode={{ label: ownReplay ? "Replay" : "", tableName: view.name }}
            botSeats={botSeatsOf(view.seats)}
            seatLabel={(seat) => <SeatTag hintsOn={seat === yourSeat ? hintsOn : undefined} info={view.seats[seat]} isHost={view.host === seat} callView={callView}
              onHandToBot={canHandToBot(seat) ? () => send({ type: "handToBot", seat }) : undefined} seat={seat} />}
            onBid={(bid) => act({ type: "bid", seat: game.currentActor, bid })}
            onChooseContract={(choice) => act({ type: "chooseContract", seat: game.currentActor, ...choice })}
            showMiniBridgeDummy={game.phase === "contract-choice" && game.hands[partnerOf(game.currentActor)].length > 0}
            confirmCalls={confirmCallsOn ? {
              meaning: (bid: Bid) => explainBid([...game.auction, { seat: game.currentActor, bid }], game.auction.length, view.style, "expert", biddingSkill(view.seats[partnerOf(game.currentActor)]), keyCardPair(view, game.currentActor)),
              initial: initialSelectedCall
            } : undefined}
            onPlay={(seat, card) => act({ type: "play", seat, card })}
            hintedBid={visibleBidHint?.bid}
            hintedCards={visiblePlayHint?.cardIds}
            explainCall={explainCallFor(game)}
            matchScore={ownReplay ? undefined : score}
            tools={<><div className="table-tools-icons"><GameMenu items={menuItems} defaultOpen={menuOpen} />
              <TakeBackButton disabled={inputDisabled || !canTakeBack(game, view.seats, yourSeat, !!view.auctionLocked)}
                title="undo your last call or card, and any bot play since, to choose again"
                onTakeBack={() => { setWaiting(true); setQueued(undefined); takeBackSent.current = true; send({ type: "takeBack" }); }} />
              {showAgreements ? <AgreementsButton replying={replying} disabled={inputDisabled || !(canAsk || replying)}
                onOpen={() => setAskingAt({ revision: view.revision })} /> : null}</div><span className="table-tools-icons"><FullscreenButton fullscreen={fullscreen} onToggle={toggleFullscreen} /><ReloadButton /></span></>}
            overlay={<>
              {view.session ? <p className="session-progress" role="status">{sessionLabel(view.session)}</p> : null}
              {asking && (canAsk || replying) ? <Agreements key={view.revision} defenders={defenders} selected={selected} request={selected ? undefined : view.agreement}
                disabled={inputDisabled} onClose={() => { setAskingAt(undefined); setDismissedAt(view.revision); }}
                {...(replying ? { onAnswer: answer => sendTableMessage({ type: "answerAgreement", revision: view.revision, answer }) }
                  : { onAsk: defender => sendTableMessage({ type: "askAgreement", revision: view.revision, defender, ...(selected && { card: selected.card }) }) })} /> : null}
              {claimPanel}
              {live && !claimPanel && rubberSummary ? <GameProgress summary={rubberSummary} /> : null}
              {live && !claimPanel ? <div className="hint-controls">
                {hintsOn && actingSeat && game.phase === "auction" ? <strong className="hand-points" aria-label={`${highCardPoints(game.hands[game.currentActor])} high-card points`}>{highCardPoints(game.hands[game.currentActor])} HCP</strong> : null}
                {visibleBidHint && game.phase === "auction" ? <p role="status"><strong>Suggested: {compactCallLabel(visibleBidHint.bid)}</strong> {visibleBidHint.reason}</p> : null}
                {visiblePlayHint && game.phase === "play" ? <p role="status">{visiblePlayHint.reason}</p> : null}
                <button className="secondary-button hint-toggle" type="button" role="switch" aria-checked={hintsOn} title={(hintsOn ? "Hide hints" : "Show hints: your points and suggested bids and cards") + (view.scoring === "rubber" ? ". Frequent Hints can reduce your rating weight." : "")} onClick={toggleHints}>Hints<span className="hint-switch" aria-hidden="true" /></button>
              </div> : null}
              {standIn ? <DraggableBanner className="online-resume" storageKey={resumeBannerKey} label={mine.autoPlay ? "Auto play is on" : "A bot is playing for you"}>
                <span>{mine.autoPlay ? "Auto play: a bot plays for you until this hand ends." : "A bot is playing for you."}</span>
                <button className="primary-button" type="button" onClick={() => send({ type: "resume" })}>{mine.autoPlay ? "Stop auto play" : "Take my seat back"}</button>
              </DraggableBanner> : null}
              {view.claimRejected ? <p className="claim-notice" role="status">{claimRejectedText(view.claimRejected)}</p> : null}
              {ownReplay ? null : replayLine}
              {live && lastResult && reviewAt === view.handNumber ?
                <PreviousResult result={lastResult} status={statusText} onClose={() => setReviewAt(undefined)} /> : null}
              {callControls}
              {callCheck}
              {rubberDialog}
              {settingsDialog}
              {feedbackDialog}
              {statusLine}
            </>}
          />
        </div>
      </main>
    );
  }

  // A finished hand: all 52 cards face-up at their seats, with the result, score, and Deal in the middle of the table.
  if (game && view.revealed && !view.handInProgress && !seatingOpen) {
    const resultClosed = closedResult === view.handNumber;
    // Once a rubber is won: deal a new one, or go back to the lobby. Close puts the card away to see the hands.
    // Seating is in the game menu.
    const resultSeat = yourSeat ? bottomSeatFor(game, yourSeat, !!game.contract && cardDecider(game, view.seats, game.contract.declarer) === yourSeat) : "south";
    const replayGame = game.phase === "complete" ? savedHandFrom(view, "preview", "")?.game : undefined;
    const resultActions = <>
      <div className="hand-actions" role="group" aria-label="Hand actions">
        <DealButton view={view} newRubber={!!rubberSummary?.wonOn} send={send} />
        {view.playAgain?.watch ? <button className="secondary-button" type="button" onClick={() => setUnwatched(undefined)}>Watch {view.playAgain.by.name}’s replay</button> : null}
        {replayGame && <ReplayButton key={`${view.handNumber}:${ownReplay}`} game={replayGame} bottomSeat={resultSeat} biddingStyle={view.style} onOpenChange={setReplayDialogOpen}
          playNote={others ? "Others at the table can watch." : undefined}
          onPlayYourself={view.canPlayAgain ? () => send({ type: "playAgain" }) : undefined} />}
        {ownReplay ? <button className="secondary-button" type="button" onClick={() => send({ type: "stopPlayAgain" })}>Back to first result</button> : null}
        {rubberSummary ? <button className="secondary-button" type="button" onClick={() => setClosedResult(view.handNumber)}>Close</button> : null}
      </div>
      {rubberSummary?.wonOn && <div className="hand-actions" role="group" aria-label="Table navigation">
        <button className="secondary-button" type="button" onClick={onLeave}>Back to lobby</button>
        {yourSeat ? <button className="secondary-button" type="button" disabled={status !== "open" || leaving} onClick={() => { setLeaving(true); send({ type: "leave" }); }}>Leave the table</button> : null}
      </div>}
      {view.invalidation?.eligible ? <InvalidationControl state={view.invalidation} onVote={() => send({ type: "invalidateHand" })} /> : null}
    </>;
    const resultMenu: GameMenuItem[] = [
      { id: "lobby", label: "Back to lobby", onSelect: onLeave, title: yourSeat ? "Keep your seat and return to the lobby" : "Return to the lobby" },
      ...(ownReplay ? [] : [seatingItem]),
      ...(view.canProposeSwap ? [{ id: "swap-seats", label: "Swap seats with partner", disabled: status !== "open",
        title: "Ask your partner to trade seats and hands with you", onSelect: () => send({ type: "proposeSeatSwap" }) }] : []),
      ...rubberItem,
      { id: "feedback", label: "Feedback", title: "Report a bug or request an enhancement", onSelect: openFeedback },
      settingsItem,
      ...(yourSeat ? [{ id: "leave", label: "Leave the table", tone: "danger" as const, disabled: status !== "open" || leaving,
        title: "Give up your seat and return to the lobby", onSelect: () => { setLeaving(true); send({ type: "leave" }); } }] : [])
    ];
    return (
      <main className="app-shell">
        <div className="game-layout play-layout result-layout">
          <TableView
            boardLabel={handLabel}
            game={game}
            handLayout={handLayout}
            biddingHistoryOrder={biddingHistoryOrder}
            bottomSeat={resultSeat}
            displayedTrick={[]}
            showCalls={false}
            onToggleCalls={() => undefined}
            explainCall={explainCallFor(game)}
            lastTrickOpen={false}
            onToggleLastTrick={() => undefined}
            revealedHands={view.revealed}
            statusText={game.phase === "complete" ? "Hand complete" : "Passed out"}
            ariaLabel={`Bridge table ${view.name}, hand result`}
            mode={{ label: ownReplay ? "Replay" : "", tableName: view.name }}
            botSeats={botSeatsOf(view.seats)}
            seatLabel={(seat) => <SeatTag hintsOn={seat === yourSeat ? hintsOn : undefined} info={view.seats[seat]} isHost={view.host === seat} callView={callView} onHandToBot={undefined} seat={seat} />}
            matchScore={ownReplay ? undefined : score}
            tools={<><GameMenu items={resultMenu} /><span className="table-tools-icons"><FullscreenButton fullscreen={fullscreen} onToggle={toggleFullscreen} /><ReloadButton /></span></>}
            overlay={<>
              {resultClosed ? null : <section className={`score-panel result-panel ${rubberSummary ? "scorecard-panel" : ""}`} aria-label="Hand result">
                {rubberVictoryVisible ? <div className="rubber-victory-overlay" role="status" aria-label="Rubber victory"><strong>Rubber won</strong><span>{rubberVictoryNames}</span></div> : null}
                <HandResultSummary game={resultFields(game)} rubberHand={rubberSummary ? rubberHand ?? null : undefined} />
                {view.replay?.record ? <FieldResult record={view.replay.record} nsScore={game.score?.score ?? 0} showPoints={game.phase === "complete"} side={partnership(yourSeat ?? "north")} /> : null}
                {view.session ? <p className="session-result-progress" role="status">{sessionLabel(view.session)}</p> : null}
                {rubberSummary ? scorecard(resultActions) : <>
                  {ownReplay ? <>
                    {view.playAgain?.original ? <p className="field-label">First time: {contractText(view.playAgain.original.contract)} by {seatNames[view.playAgain.original.contract.declarer]} · {view.playAgain.original.score.tricksTaken} tricks · {view.playAgain.original.score.score >= 0 ? "NS" : "EW"} +{Math.abs(view.playAgain.original.score.score)}</p> : null}
                    {replayLine}
                  </> : <p className="result-totals">Table score: {totals}</p>}
                  <div className="result-actions">{resultActions}</div>
                </>}
              </section>}
              {callControls}
              {callCheck}
              {rubberDialog}
              {settingsDialog}
              {feedbackDialog}
              {statusLine}
            </>}
          />
        </div>
      </main>
    );
  }

  return <SeatingPanel view={view} own={ownCharacters} totals={totals} rubberSummary={rubberSummary} rubberHand={rubberHand} scorecard={scorecard()} statusLine={statusLine} backButton={backButton} copyNote={copyNote}
    onOpenSettings={() => setSettingsOpen(true)} settingsDialog={<>{callCheck}{settingsDialog}</>} callView={callView} callControls={callControls} benOffered={benOffered && view.mode !== "minibridge"}
    onBackToTable={seatingOpen && game && (view.revealed ? !view.handInProgress : !!yourSeat && (isLive(game) || holding)) ? () => setSeatingAt(undefined) : undefined}
    onCopy={() => {
      const link = `${location.origin}${location.pathname}#/table/${view.id}`;
      const shown = () => setCopyNote(`Copy this link: ${link}`);
      try { void navigator.clipboard.writeText(link).then(() => setCopyNote("Link copied."), shown); } catch { shown(); }
    }}
    send={send} />;
}

/** Seats a bot plays: bot seats, and players a bot is standing in for. */
function botSeatsOf(seats: Readonly<Record<Seat, SeatInfo>>): Seat[] {
  return seatOrder.filter((seat) => { const info = seats[seat]; return info.kind === "bot" || (info.kind === "human" && info.standIn !== undefined); });
}

function SeatTag({ seat, info, isHost, onHandToBot, hintsOn, callView }: { callView?: CallView; seat: Seat; info: SeatInfo; isHost: boolean; onHandToBot: (() => void) | undefined; hintsOn?: boolean | undefined }) {
  if (info.kind === "empty") return null;
  const name = info.kind === "bot" ? botName(info) : info.standIn !== undefined ? `bot playing for ${info.name}` : info.name;
  return <span className="online-seat-label">
    {callView ? <SeatCall view={callView} seat={seat} /> : null}
    <span className="online-seat-name" title={name}>{name}</span>
    {info.kind === "human" && info.standIn === undefined && (hintsOn ?? info.hints) ? <span className="solo-hints-indicator" aria-label="Hints active" title="Hints active">HINTS</span> : null}
    {info.kind === "human" && info.autoPlay ? <span className="online-badge">auto play</span> : null}
    {info.kind === "human" && info.away ? <span className="online-badge">away</span> : null}
    {isHost ? <span className="online-badge">host</span> : null}
    {onHandToBot ? <button className="secondary-button online-seat-button" type="button" aria-label={`Hand to a bot for ${seatNames[seat]}`} onClick={onHandToBot}>Hand to a bot</button> : null}
  </span>;
}

/** Another player's replay of the finished hand, followed card by card with every hand face up. */
function WatchedReplay({ view, by, watch, bottomSeat, handLayout, onResult, next, overlay, callView }: {
  callView: CallView;
  view: TableViewData; by: NonNullable<TableViewData["playAgain"]>["by"]; watch: NonNullable<NonNullable<TableViewData["playAgain"]>["watch"]>;
  bottomSeat: Seat; handLayout: HandLayout; onResult(): void; next: React.ReactNode; overlay: React.ReactNode;
}) {
  const [callsOpen, setCallsOpen] = useState(false);
  const [lastTrickOpen, setLastTrickOpen] = useState(false);
  const [fullscreen, toggleFullscreen] = useFullscreen(() => {});
  const { game, seats } = watch;
  const live = isLive(game);
  const statusText = live ? `${seatNames[game.currentActor]} to ${game.phase === "auction" ? "bid" : "play"}` : game.phase === "complete" ? "Replay complete" : "Passed out";
  const actions = <><button className="secondary-button" type="button" onClick={onResult}>Back to result</button>{next}</>;
  return <main className="app-shell">
    <div className={`game-layout ${game.phase === "auction" ? "auction-layout" : "play-layout"}`}>
      <TableView game={game} bottomSeat={bottomSeat} handLayout={handLayout}
        displayedTrick={!live ? [] : lastTrickOpen || !game.currentTrick.length ? game.completedTricks.at(-1) ?? [] : game.currentTrick}
        showCalls={game.phase === "auction" || callsOpen} onToggleCalls={setCallsOpen}
        lastTrickOpen={lastTrickOpen} onToggleLastTrick={setLastTrickOpen}
        cardsDisabled bidsDisabled statusText={statusText} ariaLabel={`Watching ${by.name} replay the hand`}
        mode={{ label: `Watching ${by.name}`, frame: "watching" }} botSeats={botSeatsOf(seats)}
        seatLabel={(seat) => <SeatTag info={seats[seat]} isHost={false} callView={callView} onHandToBot={undefined} seat={seat} />}
        {...(live ? {} : { revealedHands: view.revealed })}
        tools={<span className="table-tools-icons"><FullscreenButton fullscreen={fullscreen} onToggle={toggleFullscreen} /><ReloadButton /></span>}
        overlay={<>
          {live ? <div className="history-controls" role="group" aria-label="Watching a replay">{actions}</div>
            : <section className="score-panel result-panel" aria-label="Replay result">
              <HandResultSummary game={resultFields(game)} />
              <p className="replay-notice">{by.name}’s replay · does not count</p>
              <div className="result-actions">{actions}</div>
            </section>}
          {overlay}
        </>} />
    </div>
  </main>;
}

/** Stop on the watch screen, shown only once the admin API confirms the viewer may stop this table's live run. */
function WatchedRunStop({ tableId, api, onStopped }: { tableId: string; api: BenchmarkAdminApi; onStopped(): void }) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    let current = true;
    void api.job(tableId).then((job) => { if (current) setActive(!!job && ["queued", "running", "paused"].includes(job.status)); });
    return () => { current = false; };
  }, [tableId, api]);
  return active ? <StopRunButton stop={() => api.stop(tableId)} onStopped={onStopped} /> : null;
}

function ObserverTable({ tableId, benchmarkAdmin, view, onLeave, status }: { tableId: string; benchmarkAdmin: BenchmarkAdminApi; view: TableViewData; onLeave(): void; status: ConnectionStatus }) {
  const [callsOpen, setCallsOpen] = useState(true);
  const [lastTrickOpen, setLastTrickOpen] = useState(false);
  const [fullscreen, toggleFullscreen] = useFullscreen(() => {});
  const statusLine = status === "reconnecting" ? <p className="online-status" role="status">Reconnecting…</p>
    : status === "reload" ? <p className="online-status" role="status">ContractPlay was updated. Reload to keep watching.</p>
      : status === "gone" ? <p className="online-status" role="status">This benchmark table has closed.</p> : null;
  const game = view.game;
  if (!game) return <main className="app-shell"><section className="empty-table lobby" aria-label={`Watching ${view.name}`}>
    <div className="lobby-panel"><h1>{view.name}</h1><p className="quiet-copy">Waiting for the benchmark bots to begin.</p>
      <button className="secondary-button" type="button" onClick={onLeave}>Back to open tables</button> <WatchedRunStop tableId={tableId} api={benchmarkAdmin} onStopped={onLeave} /></div>{statusLine}
  </section></main>;

  const live = isLive(game);
  const statusText = live ? `${seatNames[game.currentActor]} to ${game.phase === "auction" ? "bid" : "play"}`
    : game.phase === "complete" ? "Hand complete" : "Passed out";
  return <main className="app-shell">
    <div className={`game-layout ${game.phase === "auction" ? "auction-layout" : "play-layout"}`}>
      <TableView game={game} bottomSeat="south" displayedTrick={game.currentTrick} handLayout={loadHandLayout(browserStorage())}
        showCalls={game.phase !== "play" || callsOpen} onToggleCalls={setCallsOpen}
        lastTrickOpen={lastTrickOpen} onToggleLastTrick={setLastTrickOpen}
        showBacksAtBottom cardsDisabled bidsDisabled statusText={statusText}
        ariaLabel={`Benchmark match ${view.name}, read-only observer`} mode={{ label: "Watching", tableName: view.name, frame: "watching" }} botSeats={botSeatsOf(view.seats)}
        seatLabel={(seat) => <SeatTag info={view.seats[seat]} isHost={false} onHandToBot={undefined} seat={seat} />}
        matchScore={view.totals} revealedHands={view.revealed}
        tools={<><button className="secondary-button" type="button" onClick={onLeave}>Back to open tables</button>
          <span className="table-tools-icons"><FullscreenButton fullscreen={fullscreen} onToggle={toggleFullscreen} /><ReloadButton /><WatchedRunStop tableId={tableId} api={benchmarkAdmin} onStopped={onLeave} /></span></>}
        toolsNote={<p className="observer-note" role="status">Watching bot benchmark · read-only</p>}
        overlay={statusLine} />
    </div>
  </main>;
}
