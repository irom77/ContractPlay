import { hintSource } from "./benHints.js";
import { RubberLimit } from "./RubberLimit.js";
import { GameProgress, rubberHandLabel } from "./table/GameProgress.js";
import { ReplayButton } from "./table/ExpertReplay.js";
import { Agreements } from "./table/Agreements.js";
import { AboutDialog, ContractPlayBrand } from "./ContractPlayBrand.js";
import { RepeatProgress } from "./RepeatProgress.js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  applyAction,
  cardId,
  contractText as contractPbnText,
  claimSeatFor, explainableDefenders,
  createGameState,
  deal,
  emptyRubber,
  forcedCard,
  nextRubberDeal,
  partnership,
  recordRubberHand,
  redoAction,
  remainingTricks,
  replayOriginal,
  SEATS,
  summarizeRubber,
  playContextFor,
  requestHint,
  undoAction,
  type Aggression,
  type BotEngine,
  type BotPlayer,
  type Bid,
  type GameMode,
  type GameState,
  type HandRecord,
  type Rubber,
  type Seat,
  type SkillLevel,
  type Solver,
  type TrickCard,
  type Vulnerability
} from "@contractplay/core";
import { exportPbn } from "@contractplay/pbn";
import { groupByDay } from "./handDays.js";
import { newestHands, retainHandHistory } from "./handHistoryRetention.js";
import sampleBoardSetUrl from "./fixtures/bridge-training-ruffing-short-hand-level-1.pbn?url&no-inline";
import { deleteSavedHand, isSyncableSoloHand, loadSoloData, parseBoardSetBackup, saveSoloData, serializeBoardSetBackup, upsertBoardSetLibrary, type BoardSet, type BoardSetLibraryEntry, type OwnCharacter, type PbnMetadata, type SavedHand, type SoloData, type StorageLike } from "@contractplay/persistence";
import { checkClaim, chooseMiniBridgeContract, createBenBot, createBot, explainBid, highCardPoints, suggestBid, suggestPlay } from "@contractplay/bots";
import { boardLabel, boardSetFromLin, boardSetFromPbn, boardSetFromPbnAndUsebio, createBoardSetId, isBoardSetFile } from "./boardSet.js";
import { createClientPersistenceAdapter } from "./platformPersistence.js";
import { isNativeClient, openHandFiles, savePbnFile } from "./nativeFiles.js";
import { FullscreenButton, useFullscreen } from "./table/FullscreenButton.js";
import { ReloadButton } from "./table/ReloadButton.js";
import { AgreementsButton } from "./table/AgreementsButton.js";
import { TakeBackButton } from "./table/TakeBackButton.js";
import { createHandName, savedHandName } from "./handNames.js";
import { aggressionOptions, botEngineOptions, cardLabel, claimRejectedText, claimText, compactCallLabel, pendingClaimText, contractText, isCallAvailable, partnerOf, samePartnership, seatNames, seats } from "./table/labels.js";
import { TableView } from "./table/TableView.js";
import { useDealAnimation } from "./table/DealAnimation.js";
import { soloMode } from "./table/tableMode.js";
import { withVisibleHands } from "./table/visibleHands.js";
import { bottomSeatFor } from "./table/bottomSeat.js";
import { FORCED_PLAY_MS, forcedPlayEnabled, forcedPlayStorageKey } from "./table/forcedPlay.js";
import { queuedPlay, queueStillValid, type QueuedCard } from "./table/queuedCard.js";
import { useDismiss } from "./dismiss.js";
import { ClaimPanel } from "./table/ClaimPanel.js";
import { DraggableBanner } from "./table/DraggableBanner.js";
import { GameMenu, type GameMenuItem } from "./table/GameMenu.js";
import { loadConfirmCalls, saveConfirmCalls } from "./table/confirmCalls.js";
import { loadHandLayout, saveHandLayout, type HandLayout } from "./table/handLayout.js";
import { REPLAY_FREQUENCY } from "@contractplay/protocol";
import { loadBiddingHistoryOrder, saveBiddingHistoryOrder, type BiddingHistoryOrder } from "./table/biddingHistoryOrder.js";
import { UserPreferences } from "./table/UserPreferences.js";
import { FieldResult } from "./table/FieldResult.js";
import { fetchReplay, replayNotice, useSoloResultPost } from "./replays.js";
import { askBen, CustomEngineField } from "./benBots.js";
import { askBot } from "./botWorker.js";
import { botSettingsAt, castCharacterAt, castHasCustom, loadSoloSetup, saveSoloSetup, soloSetupStored, type BotCast, type CustomEngine, type SoloScoring } from "./soloSetup.js";
import { BotCastFields } from "./table/BotCastFields.js";
import { castMemberName, editedNote, loadPartnerResults, opponentStats, opponentSummary, partnerResultOf, partnerStats, partnerSummary, recordPartnerResult, type PartnerResult } from "./partnerResults.js";
import { compassSideNames, handsOnCard, Scorecard, weTheySideNames } from "./table/Scorecard.js";
import { ContractOutcome, HandRecordFlags } from "./table/ResultSummary.js";
import { currentAccount } from "./online/auth.js";
import { syncOnlineHands, uploadSoloHand } from "./online/handHistory.js";
import { syncBotResults, uploadBotResult } from "./online/botResultsSync.js";
import { CharacterLimitError, syncCharacters, uploadCharacters } from "./online/charactersSync.js";
import { applyCharacters, changedCharacters, charactersFor, loadOwnCharacters, saveOwnCharacters } from "./ownCharacters.js";
import { serviceUrl } from "./online/connection.js";
import type { BenchmarkPracticeSetup } from "./online/benchmarkPractice.js";
import { FeedbackDialog } from "./feedback/FeedbackDialog.js";
import { soloFeedbackDiagnostics, type FeedbackDiagnostics } from "./feedback/diagnostics.js";
import { captureTableScreenshot } from "./feedback/screenshot.js";

const vulnerabilities: readonly Vulnerability[] = ["None", "NS", "EW", "Both"];
const hintsStorageKey = "contractplay.hints";
/** How long a hint may take before the table says it is being worked out; quicker ones just appear. */
const HINT_THINKING_MS = 300;
/** How long the robots seem to think about a claim, so the player sees it being checked. */
const CLAIM_CHECK_MS = 800;
type ScoringFormat = SoloScoring;

function createHandId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function createMemoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: (key) => { values.delete(key); } };
}

/** The robot that answers a claim for the other side: the first defender for a declaring-side claim, else declarer. */
function claimAnswerer(game: GameState, claimSeat: Seat): Seat {
  const declarer = game.contract!.declarer;
  return samePartnership(claimSeat, declarer) ? seats.find((seat) => !samePartnership(seat, declarer))! : declarer;
}

const playedOn = (hand: SavedHand): string => new Date(hand.savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const playedAt = (hand: SavedHand): string => new Date(hand.savedAt).toLocaleTimeString(undefined, { timeStyle: "short" });
/** Focuses a dialog itself as it opens: focusing its Close button would scroll a long one to the bottom. */
const focusDialog = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

function reviewState(game: GameState, cursor: number): GameState {
  let state = game;
  while (state.history.cursor > cursor) state = undoAction(state);
  while (state.history.cursor < cursor) state = redoAction(state);
  return state;
}

/**
 * A fixed solo table for the UI previews (`#/mocks`): the hand and settings come from `storage`, and nothing moves on its
 * own, so no bot, forced, or queued card is ever played. Clicks still work, but only on this in-memory copy.
 */
export type SoloPreview = Readonly<{
  storage: StorageLike;
  /** Play against bots from this seat; without it the table is manual and the user plays all four hands. */
  userSeat?: Seat;
  /** The bots play the user's cards for the rest of the hand (Auto play). */
  autoPlay?: boolean;
  /** The claim picker is open. */
  claiming?: boolean;
  menuOpen?: boolean;
  /** The named bots around the player; without it the preview keeps the stored (default) cast. */
  cast?: BotCast;
  /** One of the game menu's dialogs is open. */
  dialog?: MenuDialog;
  /** The editor is open on this own character. */
  editingCharacter?: string;
  /** Review this saved hand at this action. */
  review?: Readonly<{ handId: string; cursor: number }>;
  /** Show the original table's play of the current board at this action. */
  viewOriginal?: number;
}>;

/** The game menu's larger entries open as dialogs over the table. */
export type MenuDialog = "settings" | "rubber" | "hands" | "about" | "feedback";
/** Shared with online play, so the Auto play banner stays where the player last put it. */
const autoPlayBannerKey = "contractplay.resumeBanner";

/** The event of a record made for a saved deal played again: such a hand never counts toward scores or results. */
const PREVIOUS_ATTEMPTS = "Previous attempts";

/**
 * `initialDialog` opens a menu dialog on arrival, as when the lobby links to Recent hands. `autoStart` deals a hand on
 * arrival (the lobby's Play panel), unless a hand is still being bid or played, which is resumed instead.
 */
export default function App({ solver, preview, initialDialog, autoStart, benchmarkPractice, onExitBenchmarkPractice }: { solver?: Solver; preview?: SoloPreview; initialDialog?: MenuDialog; autoStart?: boolean; benchmarkPractice?: BenchmarkPracticeSetup; onExitBenchmarkPractice?: () => void } = {}) {
  const frozen = !!preview;
  const practiceStorage = useMemo(createMemoryStorage, [benchmarkPractice]);
  const persistence = useMemo(() => createClientPersistenceAdapter(preview?.storage ?? (benchmarkPractice ? practiceStorage : window.localStorage)), [preview, benchmarkPractice, practiceStorage]);
  const [soloData, setSoloData] = useState<SoloData>(() => {
    if (!benchmarkPractice) return loadSoloData(persistence.storage);
    const game = createGameState(benchmarkPractice.record);
    return { version: 1, currentHandId: createHandId(), currentGame: game, completedHands: [], currentRecord: benchmarkPractice.record,
      boardSet: { name: benchmarkPractice.record.event ?? "Bot benchmark practice", records: [benchmarkPractice.record], position: 0 }, handsStarted: 1 };
  });
  const latestSoloData = useRef(soloData);
  latestSoloData.current = soloData;
  const pbnFileInput = useRef<HTMLInputElement>(null);
  const [game, setGame] = useState<GameState | undefined>(() => soloData.currentGame ?? undefined);
  const [currentHandId, setCurrentHandId] = useState(() => soloData.currentHandId ?? (soloData.currentGame ? createHandId() : ""));
  const [dealer, setDealer] = useState<Seat>(() => soloData.currentGame?.dealer ?? "north");
  const [vulnerability, setVulnerability] = useState<Vulnerability>(() => soloData.currentGame?.vulnerability ?? "None");
  // Previews fix their own table; otherwise solo opens with the setup the player (or the lobby's Play panel) last chose.
  const [initialSetup] = useState(() => preview ? { ...loadSoloSetup(persistence.storage), gameMode: soloData.currentGame?.mode ?? loadSoloSetup(persistence.storage).gameMode,
    opponents: preview.userSeat !== undefined ? "bots" as const : "manual" as const, seat: preview.userSeat ?? "north", ...(preview.cast ? { cast: preview.cast } : {}) }
    // A hand left unfinished before setups were remembered was at a manual table, solo's old default: keep it there.
    : benchmarkPractice ? { ...loadSoloSetup(persistence.storage), opponents: "bots" as const, seat: benchmarkPractice.userSeat,
      botSkill: benchmarkPractice.botSkill, biddingStyle: benchmarkPractice.biddingStyle, botAggression: benchmarkPractice.botAggression,
      cast: benchmarkPractice.cast, scoring: "single" as const, botEngine: benchmarkPractice.onlineBots ? "sim" as const : "rules" as const, customEngine: "built-in" as const }
    : !soloSetupStored(persistence.storage) && (soloData.currentGame?.phase === "auction" || soloData.currentGame?.phase === "contract-choice" || soloData.currentGame?.phase === "play")
      ? { ...loadSoloSetup(persistence.storage), opponents: "manual" as const, gameMode: soloData.currentGame.mode ?? "auction" }
      : loadSoloSetup(persistence.storage));
  // A benchmark deal is practised against the bots that played it.
  const onlineBots = benchmarkPractice?.onlineBots ?? false;
  const [playAgainstBots, setPlayAgainstBots] = useState(initialSetup.opponents === "bots");
  const [userSeat, setUserSeat] = useState<Seat>(initialSetup.seat);
  const [botSkill, setBotSkill] = useState<SkillLevel>(initialSetup.botSkill);
  const [biddingStyle, setBiddingStyle] = useState<"SAYC" | "2/1">(initialSetup.biddingStyle);
  const [gameMode] = useState<GameMode>(initialSetup.gameMode);
  const [botAggression, setBotAggression] = useState<Aggression>(initialSetup.botAggression);
  const [botEngine, setBotEngine] = useState<BotEngine>(initialSetup.botEngine);
  const [customEngine, setCustomEngine] = useState<CustomEngine>(initialSetup.customEngine);
  const [cast, setCast] = useState<BotCast>(initialSetup.cast);
  const [partnerResults, setPartnerResults] = useState<readonly PartnerResult[]>(() => loadPartnerResults(persistence.storage));
  // Every character stored on this device; the player sees and plays only their own (see `charactersFor`).
  const [storedCharacters, setStoredCharacters] = useState<readonly OwnCharacter[]>(() => loadOwnCharacters(persistence.storage));
  const [accountPlayerId, setAccountPlayerId] = useState<string>();
  // Which account's characters to show matters only once some belong to an account, so only then is the account asked for.
  const anySynced = storedCharacters.some((character) => character.owner !== undefined);
  useEffect(() => {
    if (frozen || !anySynced || serviceUrl() === undefined) return;
    let active = true;
    void currentAccount().then((account) => { if (active) setAccountPlayerId(account?.playerId); }).catch(() => {});
    return () => { active = false; };
  }, [frozen, anySynced]);
  const ownCharacters = useMemo(() => charactersFor(storedCharacters, accountPlayerId), [storedCharacters, accountPlayerId]);
  const [auctionShown, setAuctionShown] = useState(false);
  const [fullscreen, toggleFullscreen] = useFullscreen(() => setMessage("Full screen is not available here."));
  const [pbnInput, setPbnInput] = useState("");
  const [currentPbnMetadata, setCurrentPbnMetadata] = useState<PbnMetadata | undefined>(() => soloData.currentPbnMetadata);
  const [message, setMessage] = useState("");
  const [hintsOn, setHintsOn] = useState(() => {
    try { return persistence.storage.getItem(hintsStorageKey) === "on"; } catch { return false; }
  });
  const [forcedPlayOn, setForcedPlayOn] = useState(() => forcedPlayEnabled(persistence.storage));
  const [handLayout, setHandLayout] = useState(() => loadHandLayout(persistence.storage));
  const [confirmCallsOn, setConfirmCallsOn] = useState(() => loadConfirmCalls(persistence.storage));
  const [biddingHistoryOrder, setBiddingHistoryOrder] = useState(() => loadBiddingHistoryOrder(persistence.storage));
  // The position a take-back returned to: a forced card there waits for the player instead of replaying at once.
  const [takenBackTo, setTakenBackTo] = useState<GameState>();
  const [maxHands, setMaxHands] = useState(initialSetup.maxHands);
  const [scoring, setScoring] = useState<ScoringFormat>(initialSetup.scoring);
  useEffect(() => {
    if (!frozen) saveSoloSetup(persistence.storage, { opponents: playAgainstBots ? "bots" : "manual", seat: userSeat, botSkill, biddingStyle, gameMode, botAggression, cast, scoring, maxHands, botEngine, customEngine });
  }, [frozen, persistence, playAgainstBots, userSeat, botSkill, biddingStyle, gameMode, botAggression, cast, scoring, maxHands, botEngine, customEngine]);
  const [rubber, setRubber] = useState<Rubber>(() => soloData.rubber ?? emptyRubber());
  const [boardSet, setBoardSet] = useState<BoardSet | undefined>(() => soloData.boardSet);
  const [boardSetLibrary, setBoardSetLibrary] = useState<readonly BoardSetLibraryEntry[]>(() => soloData.boardSetLibrary ?? []);
  const [currentRecord, setCurrentRecord] = useState<HandRecord | undefined>(() => soloData.currentRecord);
  // New hands dealt so far: every fourth one asks for an archived deal to replay, and New hand waits for the answer.
  const [handsStarted, setHandsStarted] = useState(() => soloData.handsStarted ?? 0);
  const [replayPending, setReplayPending] = useState(false);
  const replayPendingRef = useRef(false);
  // A new hand is shuffled and dealt on the felt before its cards appear; the hand on the table at start-up is not.
  const dealing = useDealAnimation(currentHandId || undefined);
  const currentHandIdRef = useRef(currentHandId);
  currentHandIdRef.current = currentHandId;
  // The rubber as it stands, for a new hand dealt once a replay request has been answered.
  const rubberRef = useRef(rubber);
  rubberRef.current = rubber;
  // The hand whose end-of-hand scorecard the user closed.
  const [closedScorecard, setClosedScorecard] = useState<string | null>(null);
  const [bidHint, setBidHint] = useState<{ game: GameState; bid: Bid; reason: string }>();
  const [playHint, setPlayHint] = useState<{ game: GameState; cardIds: ReadonlySet<string>; reason: string }>();
  // The position whose hint is taking long enough to say so.
  const [thinkingHint, setThinkingHint] = useState<GameState>();
  const [explainedCall, setExplainedCall] = useState<{ key: string; index: number }>();
  const [temporaryTrick, setTemporaryTrick] = useState<{ handId: string; cards: readonly TrickCard[] }>();
  const [lastTrickOpen, setLastTrickOpen] = useState(false);
  const [reviewHandId, setReviewHandId] = useState<string | undefined>(preview?.review?.handId);
  const [reviewCursor, setReviewCursor] = useState(preview?.review?.cursor ?? preview?.viewOriginal ?? 0);
  // The original table's play of the shown board, opened from its result, and the review cursor to return to.
  const [original, setOriginal] = useState<{ game: GameState; returnCursor: number } | undefined>(() => {
    const game = preview?.viewOriginal !== undefined && soloData.currentRecord ? replayOriginal(soloData.currentRecord) : undefined;
    return game ? { game, returnCursor: 0 } : undefined;
  });
  const [dialog, setDialog] = useState<MenuDialog | undefined>(preview?.dialog ?? initialDialog);
  const [feedbackDiagnostics, setFeedbackDiagnostics] = useState<FeedbackDiagnostics>();
  const [feedbackScreenshot, setFeedbackScreenshot] = useState<string>();
  useEffect(() => {
    if (frozen || benchmarkPractice || dialog !== "hands" || serviceUrl() === undefined) return;
    let active = true;
    void currentAccount().then(async account => {
      if (!active || !account) return;
      setAccountPlayerId(account.playerId);
      await syncOnlineHands(persistence.storage, account);
      if (active) setSoloData(loadSoloData(persistence.storage));
      // Results with named bots follow the account too; a failure here just waits for the next sync.
      const results = await syncBotResults(persistence.storage, account).catch(() => undefined);
      if (active && results) setPartnerResults(results);
      const characters = await syncCharacters(persistence.storage, account).catch((error: unknown) => {
        if (active && error instanceof CharacterLimitError) {
          setMessage("Your account already holds 24 characters, so your newest ones are kept only in this browser. Delete some to make room.");
        }
        return loadOwnCharacters(persistence.storage);
      });
      if (active) setStoredCharacters(characters);
    }).catch(() => { if (active) setMessage("Online history could not sync. Your local hands are still available; reopen Recent hands to retry."); });
    return () => { active = false; };
  }, [dialog, frozen, benchmarkPractice, persistence]);
  // The hand the user has handed over: bots make every remaining call and play for it.
  const [botsFinishHandId, setBotsFinishHandId] = useState<string | undefined>(preview?.autoPlay ? currentHandId : undefined);
  // A card the user picked before their turn, played for them when it comes.
  const [queued, setQueued] = useState<QueuedCard>();
  // The position the claim picker was opened in; it closes when the position changes.
  const [claimPickedAt, setClaimPickedAt] = useState<GameState | undefined>(preview?.claiming ? game : undefined);
  // A claim against robots being checked, for the position it was made in.
  const [soloClaim, setSoloClaim] = useState<{ game: GameState; seat: Seat; tricks: number }>();
  const botsFinishing = !!currentHandId && botsFinishHandId === currentHandId;
  const assistance = useRef({ id: currentHandId, hints: false, auto: false, ...soloData.currentAssistance });
  const botsFinishingRef = useRef(botsFinishing);
  botsFinishingRef.current = botsFinishing;
  const trickTimerRef = useRef<number | undefined>(undefined);
  const previousTrickState = useRef({
    handId: currentHandId,
    cursor: game?.history.cursor ?? 0,
    completedCount: game?.completedTricks.length ?? 0
  });

  useEffect(() => {
    const previous = previousTrickState.current;
    const next = {
      handId: currentHandId,
      cursor: game?.history.cursor ?? 0,
      completedCount: game?.completedTricks.length ?? 0
    };
    const newHand = previous.handId !== next.handId;
    if (!newHand && hintsOn && next.cursor > previous.cursor &&
        game?.history.actions.slice(previous.cursor, next.cursor).some(action => action.type === "bid" || action.type === "play")) {
      toggleHints();
    }
    const undone = !newHand && next.cursor < previous.cursor;

    if (newHand || !game || undone) {
      if (trickTimerRef.current !== undefined) window.clearTimeout(trickTimerRef.current);
      trickTimerRef.current = undefined;
      setTemporaryTrick(undefined);
      setLastTrickOpen(false);
    } else if (next.completedCount > previous.completedCount) {
      if (trickTimerRef.current !== undefined) window.clearTimeout(trickTimerRef.current);
      const completed = game.completedTricks.at(-1);
      if (completed) {
        setTemporaryTrick({ handId: currentHandId, cards: completed });
        setLastTrickOpen(false);
        trickTimerRef.current = window.setTimeout(() => {
          setTemporaryTrick(undefined);
          trickTimerRef.current = undefined;
        }, botsFinishingRef.current ? 800 : 2000);
      }
    } else if (game.currentTrick.length > 0) {
      setLastTrickOpen(false);
    }

    previousTrickState.current = next;
  }, [game, currentHandId]);

  useEffect(() => () => {
    if (trickTimerRef.current !== undefined) window.clearTimeout(trickTimerRef.current);
  }, []);

  useEffect(() => {
    setLastTrickOpen(false);
  }, [reviewHandId, original]);

  useEffect(() => persistence.onSuspend(() => saveSoloData(persistence.storage, latestSoloData.current)), [persistence]);

  useEffect(() => {
    if (!game || !currentHandId) return;
    if (assistance.current.id !== currentHandId) assistance.current = { id: currentHandId, hints: false, auto: false };
    const { hints, auto } = assistance.current;
    let completedHands = soloData.completedHands;
    if (game.phase === "complete") {
      const existing = completedHands.find((hand) => hand.id === currentHandId);
      const record: SavedHand = {
        id: currentHandId,
        ...(existing && !soloData.currentAssistance ? {} : { assistance: auto ? hints ? "Both" : "AutoPlay" : hints ? "Hints" : "Unaided" }),
        // Named after the dealt cards of the player's seat against bots, otherwise South's.
        name: existing?.name ?? createHandName(game.initialDeal[playAgainstBots ? userSeat : "south"], new Set(completedHands.map(savedHandName))),
        playerSeat: existing?.playerSeat ?? (playAgainstBots ? userSeat : "south"),
        game,
        ...(game.mode === "minibridge" ? { miniBridge: true } : {}),
        savedAt: existing?.savedAt ?? new Date().toISOString(),
        ...(currentPbnMetadata ? { pbnMetadata: currentPbnMetadata } : {}),
        ...(currentRecord ? { record: currentRecord } : {}),
        // A hand already saved to the account keeps its owner when it is saved again.
        ...(existing?.onlineHistory ? { onlineHistory: existing.onlineHistory } :
          currentRecord?.event === PREVIOUS_ATTEMPTS && accountPlayerId
            ? { onlineHistory: { source: "user-imported", competitive: false, ownerPlayerId: accountPlayerId } } : {})
      };
      completedHands = retainHandHistory([record, ...completedHands.filter((hand) => hand.id !== currentHandId)]);
    }
    const nextData: SoloData = {
      version: 1,
      currentHandId,
      currentGame: game,
      currentAssistance: { hints, auto },
      ...(currentPbnMetadata ? { currentPbnMetadata } : {}),
      completedHands,
      rubber,
      ...(boardSet ? { boardSet } : {}),
      ...(boardSetLibrary.length ? { boardSetLibrary } : {}),
      ...(currentRecord ? { currentRecord } : {}),
      ...(handsStarted ? { handsStarted } : {})
    };
    latestSoloData.current = nextData;
    saveSoloData(persistence.storage, nextData);
    setSoloData(nextData);
  }, [game, currentHandId, currentPbnMetadata, rubber, boardSet, boardSetLibrary, currentRecord, handsStarted]);

  // A hand finished with a named partner counts towards your results with them, once per finish (a hand taken back and
  // finished again replaces its result). The hand open when solo starts was counted when it was finished.
  const resultCountedFor = useRef(game);
  // A deal played again does not count.
  const dealtAgain = currentRecord?.event === PREVIOUS_ATTEMPTS;
  useEffect(() => {
    if (frozen || benchmarkPractice || dealtAgain || !game || !currentHandId || !playAgainstBots || resultCountedFor.current === game) return;
    resultCountedFor.current = game;
    const result = partnerResultOf(currentHandId, game, userSeat, cast, { at: Date.now() }, ownCharacters);
    if (!result) return;
    setPartnerResults(recordPartnerResult(persistence.storage, result));
    if (serviceUrl() === undefined) return;
    void currentAccount().then(async (account) => {
      if (account) setPartnerResults(await uploadBotResult(persistence.storage, account, result));
    }).catch(() => {});
  }, [frozen, benchmarkPractice, dealtAgain, game, currentHandId, playAgainstBots, userSeat, cast, persistence, ownCharacters]);
  // The player's own characters: kept here, and sent to the account for a signed-in player (a failure waits for the next sync).
  const saveOwn = (next: OwnCharacter[]) => {
    const changed = changedCharacters(ownCharacters, next);
    if (frozen || benchmarkPractice) { setStoredCharacters(applyCharacters(storedCharacters, changed)); return; }
    // Into the stored list as it is now, so a sync that just landed isn't overwritten.
    setStoredCharacters(saveOwnCharacters(persistence.storage, applyCharacters(loadOwnCharacters(persistence.storage), changed)));
    if (serviceUrl() === undefined) return;
    void currentAccount().then(async (account) => {
      if (account) setStoredCharacters(await uploadCharacters(persistence.storage, account, changed));
    }).catch(() => {});
  };
  const castRecords = useMemo(() => ({ partners: partnerStats(partnerResults), opponents: opponentStats(partnerResults), results: partnerResults }), [partnerResults]);
  const partnerRecords = castRecords.partners;

  // Hands played against bots on dealt or replayed deals go to the archive; imported, board-set and repeated ones do not.
  useSoloResultPost(currentHandId, game, !frozen && !benchmarkPractice && playAgainstBots && !currentPbnMetadata && !boardSet && (!currentRecord || !!currentRecord.replay), currentRecord?.replay?.dealId);

  // A signed-in player's finished hand goes to their account at once (dealt or replayed only); a failure retries on the next sync.
  const uploadedHandId = useRef(game?.phase === "complete" ? currentHandId : undefined);
  useEffect(() => {
    if (frozen || benchmarkPractice || !currentHandId || game?.phase !== "complete" || uploadedHandId.current === currentHandId || serviceUrl() === undefined) return;
    // The finished hand reaches the saved list one render after the game ends.
    const hand = soloData.completedHands.find((candidate) => candidate.id === currentHandId);
    if (!hand) return;
    uploadedHandId.current = currentHandId;
    if (!isSyncableSoloHand(hand)) return;
    void currentAccount().then(async (account) => {
      if (!account) return;
      await uploadSoloHand(persistence.storage, account, hand);
      setSoloData(loadSoloData(persistence.storage));
    }).catch(() => {});
  }, [frozen, benchmarkPractice, currentHandId, game, soloData, persistence]);

  // A rubber hand is scored when it ends, and loses its score again if it is taken back from the end.
  useEffect(() => {
    if (game && currentHandId) setRubber((current) => recordRubberHand(current, currentHandId, game));
  }, [game, currentHandId]);

  useEffect(() => {
    const declaringSideIsHumanControlled = !!game?.contract && game.phase === "play" &&
      (game.completedTricks.length > 0 || game.currentTrick.length > 0) &&
      samePartnership(userSeat, game.contract.declarer) &&
      samePartnership(game.currentActor, game.contract.declarer);
    if (frozen || !game || temporaryTrick || game.phase === "complete" || game.phase === "passed-out") return;
    if (game.phase !== "contract-choice" && !botsFinishing && (!playAgainstBots || game.currentActor === userSeat || declaringSideIsHumanControlled)) return;
    let cancelled = false;
    const turn = new AbortController();
    const turnState = game;
    const decide = async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      if (cancelled) return;
      const actorSeat = turnState.currentActor;
      // Each seat's bot is its cast character, or the custom bot (as is the bot playing for the player on auto play).
      const settings = botSettingsAt({ cast, botSkill, botAggression, botEngine }, actorSeat, userSeat, ownCharacters);
      const config = { skill: settings.skill, partnerSkill: biddingSkill(partnerOf(actorSeat)), biddingStyle, aggression: settings.aggression,
        ...(settings.traits ? { traits: settings.traits } : {}), engine: settings.engine };
      // A simulating bot thinks in a worker, so the table stays responsive.
      const builtIn: Pick<BotPlayer, "chooseBid" | "chooseCard"> = settings.engine === "sim"
        ? { chooseBid: (hand, auction, seat, vulnerability = turnState.vulnerability) => askBot("bid", { online: onlineBots, config, hand, auction, seat, vulnerability }),
          chooseCard: (context) => askBot("card", { online: onlineBots, config, context }) }
        : createBot(config);
      // BEN plays the custom bots only, and needs an auction, which MiniBridge has none of.
      // Dummy's cards are declarer's to play, so whoever plays declarer's hand plays both.
      const playingSeat = turnState.phase === "play" && turnState.contract && samePartnership(actorSeat, turnState.contract.declarer) ? turnState.contract.declarer : actorSeat;
      const bot = customEngine === "ben" && turnState.mode !== "minibridge" && !castCharacterAt(cast, playingSeat, userSeat, ownCharacters)
        ? createBenBot(config, askBen, builtIn, { signal: turn.signal }) : builtIn;
      const dummy = partnerOf(actorSeat);
      const action = turnState.phase === "contract-choice"
        ? { type: "chooseContract" as const, seat: actorSeat, ...chooseMiniBridgeContract(turnState.hands[actorSeat], turnState.hands[dummy], turnState.highCardPoints![actorSeat] + turnState.highCardPoints![dummy]) }
        : turnState.phase === "auction"
        ? { type: "bid" as const, seat: actorSeat, bid: await bot.chooseBid(turnState.hands[actorSeat], turnState.auction, actorSeat, turnState.vulnerability) }
        : { type: "play" as const, seat: actorSeat, card: await bot.chooseCard(playContextFor(turnState, actorSeat)) };
      if (cancelled) return;
      const result = applyAction(turnState, action);
      if (result.ok && botsFinishing && (actorSeat === userSeat || declaringSideIsHumanControlled) &&
          (action.type === "bid" || (action.type === "play" && !forcedCard(turnState)))) assistance.current.auto = true;
      if (result.ok) setGame((current) => current === turnState ? result.state : current);
    };
    // A dropped turn ends with an error nobody needs to hear about.
    decide().catch((error: unknown) => { if (!cancelled) throw error; });
    return () => { cancelled = true; turn.abort(); };
  }, [frozen, game, playAgainstBots, botsFinishing, temporaryTrick, userSeat, biddingStyle, botSkill, botAggression, botEngine, customEngine, onlineBots, cast, ownCharacters]);

  const actor = game?.currentActor;
  const selectedHand = reviewHandId ? newestHands(soloData.completedHands).find((hand) => hand.id === reviewHandId) : undefined;
  // The original play is looked at over the hand it belongs to, live or reviewed.
  const reviewedGame = original?.game ?? selectedHand?.game;
  const shownGame = reviewedGame ? reviewState(reviewedGame, reviewCursor) : game;
  const isReviewing = !!reviewedGame;
  const shownActor = shownGame?.currentActor;
  const userControlsDeclaringSide = !!shownGame?.contract &&
    (shownGame.completedTricks.length > 0 || shownGame.currentTrick.length > 0) &&
    !!shownActor && samePartnership(userSeat, shownGame.contract.declarer) &&
    samePartnership(shownActor, shownGame.contract.declarer);
  const canShowHand = !isReviewing && !!game && !!actor &&
    (game.phase === "auction" || game.phase === "contract-choice" || game.phase === "play") &&
    !botsFinishing && (!playAgainstBots || actor === userSeat || userControlsDeclaringSide);
  const biddingSkill = (seat: Seat) => playAgainstBots && (seat !== userSeat || botsFinishing)
    ? botSettingsAt({ cast, botSkill, botAggression }, seat, userSeat, ownCharacters).skill : "expert";
  // A pair of Expert bots on Simulation, or the player and such a partner, plays key-card Blackwood.
  const keyCardPair = (seat: Seat) => playAgainstBots && botEngine === "sim" && biddingSkill(seat) === "expert" && biddingSkill(partnerOf(seat)) === "expert";
  // Hints are worked out for the position the user is about to act in, and dropped as soon as the position changes.
  const hintGame = hintsOn && canShowHand ? game : undefined;
  const visibleBidHint = hintGame && bidHint?.game === hintGame ? bidHint : undefined;
  const visibleHint = hintGame && playHint?.game === hintGame ? playHint : undefined;
  const hintThinking = !!hintGame && thinkingHint === hintGame && !visibleBidHint && !visibleHint;
  useEffect(() => {
    if (!game || isReviewing || game.phase === "complete") return;
    if (visibleBidHint || (visibleHint && !forcedCard(game))) assistance.current.hints = true;
  }, [game, isReviewing, visibleBidHint, visibleHint]);
  const callsKey = `${original ? "original:" : ""}${reviewHandId ?? currentHandId}:${shownGame?.auction.length ?? 0}`;
  const shownExplanation = explainedCall?.key === callsKey ? explainedCall.index : undefined;

  useEffect(() => {
    if (!hintGame) return;
    let cancelled = false;
    const seat = hintGame.currentActor;
    const thinking = window.setTimeout(() => setThinkingHint(hintGame), HINT_THINKING_MS);
    const settled = () => {
      window.clearTimeout(thinking);
      if (!cancelled) setThinkingHint(undefined);
    };
    const request = new AbortController();
    const useBen = playAgainstBots && customEngine === "ben" && hintGame.mode !== "minibridge" && castHasCustom(cast, ownCharacters) && !preview;
    const source = hintSource(useBen, biddingStyle, request.signal);
    const failed = () => { if (!cancelled) setMessage("Unable to get a hint. Please try again."); };
    if (hintGame.phase === "auction") {
      // With Expert bots on Simulation, the hint is the simulated Expert's call and how it did on likely layouts.
      const hand = hintGame.hands[seat], { auction, vulnerability } = hintGame, partnerSkill = biddingSkill(partnerOf(seat)), keyCards = keyCardPair(seat);
      source.bid([hand, auction, seat, vulnerability], () => botEngine === "sim" ? askBot("bidHint", { online: onlineBots, hand, auction, seat, style: biddingStyle, partnerSkill, keyCards, vulnerability })
        : suggestBid(hand, auction, seat, biddingStyle, partnerSkill, keyCards)).then((suggestion) => {
        if (!cancelled && isCallAvailable(hintGame, suggestion.bid)) setBidHint({ game: hintGame, ...suggestion });
      }).catch(failed).finally(settled);
    } else if (hintGame.phase === "play") {
      const context = playContextFor(hintGame, seat);
      const suggestion = solver && !useBen
        ? requestHint(context, solver).then((cards) => ({ cards, reason: "Recommended by the solver." }))
        // With Expert bots on Simulation, the hint is the simulated Expert's card and how it did on likely layouts.
        : source.play(context, () => botEngine === "sim" ? askBot("playHint", { online: onlineBots, context, style: biddingStyle }) : suggestPlay(context))
          .then(({ card, reason }) => ({ cards: [card], reason }));
      suggestion.then(({ cards, reason }) => {
        if (!cancelled) setPlayHint({ game: hintGame, cardIds: new Set(cards.map(cardId)), reason });
      }).catch(failed).finally(settled);
    } else settled();
    return () => { cancelled = true; request.abort(); window.clearTimeout(thinking); };
  }, [hintGame, customEngine, preview, biddingStyle, solver, playAgainstBots, botsFinishing, userSeat, cast, botSkill, botAggression, botEngine, onlineBots, ownCharacters]);

  // The user may claim on their own play turn (as declarer, on dummy's turn too); not while bots finish or in review.
  const claimSeat = canShowHand && game?.phase === "play" ? claimSeatFor(game) : undefined;
  const soloClaimPending = !!soloClaim && soloClaim.game === game && claimSeat !== undefined;
  const [askingAt, setAskingAt] = useState<{ game: GameState; play?: TrickCard }>();
  const defenders = game && canShowHand && playAgainstBots && !soloClaimPending ? explainableDefenders(game) : [];
  // The button stays put, dimmed, while the defenders play.
  const showAgreements = !isReviewing && playAgainstBots && !botsFinishing && game?.phase === "play" &&
    !!game.contract && samePartnership(userSeat, game.contract.declarer) &&
    (game.completedTricks.length > 0 || game.currentTrick.length > 0);
  const asking = defenders.length > 0 && !!game && askingAt?.game === game;
  const pickingClaim = !!game && claimPickedAt === game && claimSeat !== undefined && !soloClaimPending;

  // The robots on the other side answer a claim with the exact check, and accept only a proven one.
  useEffect(() => {
    if (!soloClaimPending || !soloClaim) return;
    const pending = soloClaim;
    const timer = window.setTimeout(() => {
      const action = { type: "claim" as const, seat: pending.seat, tricks: pending.tricks };
      const result = checkClaim(pending.game, action) === "proven" ? applyAction(pending.game, action) : undefined;
      setSoloClaim(undefined);
      if (result?.ok) {
        setGame((current) => current === pending.game ? result.state : current);
        setMessage("");
      } else {
        setMessage(claimRejectedText({ tricks: pending.tricks, by: claimAnswerer(pending.game, pending.seat) }));
      }
    }, CLAIM_CHECK_MS);
    return () => window.clearTimeout(timer);
  }, [soloClaimPending, soloClaim]);

  function claim(tricks: number) {
    if (!game || claimSeat === undefined) return;
    setClaimPickedAt(undefined);
    if (!playAgainstBots) {
      // At a manual table the user plays both sides, so the claim stands at once.
      submitAction({ type: "claim", seat: claimSeat, tricks });
      return;
    }
    setMessage("");
    setSoloClaim({ game, seat: claimSeat, tricks });
  }

  // A card the user must play (the only legal one) is played for them after a short pause.
  const forced = !frozen && canShowHand && forcedPlayOn && !temporaryTrick && !soloClaimPending && !asking && !pickingClaim && game !== takenBackTo && game ? forcedCard(game) : undefined;
  useEffect(() => {
    if (!forced || !game) return;
    const turnState = game;
    const timer = window.setTimeout(() => {
      const result = applyAction(turnState, { type: "play", seat: turnState.currentActor, card: forced });
      if (result.ok) setGame((current) => current === turnState ? result.state : current);
    }, FORCED_PLAY_MS);
    return () => window.clearTimeout(timer);
  }, [forced, game]);

  // Seats whose queued card is kept: against bots, the user's own and, once dummy is down, dummy's when the user declares.
  // None while a claim is being checked, which clears the queue.
  const queueOwnerSeats: readonly Seat[] = !isReviewing && playAgainstBots && !botsFinishing && !soloClaimPending && game?.phase === "play"
    ? game.contract?.declarer === userSeat && (game.currentTrick.length > 0 || game.completedTricks.length > 0) ? [userSeat, partnerOf(userSeat)] : [userSeat]
    : [];
  const activeQueued = queued && game && queueOwnerSeats.includes(queued.seat) && queueStillValid(game, queued, currentHandId, soloClaimPending) ? queued : undefined;
  useEffect(() => {
    if (queued && !activeQueued) setQueued(undefined);
  }, [queued, activeQueued]);

  // The queued card is played like a forced one, after the same pause; when a card is forced it is that card, so only one plays.
  const queuedNow = !frozen && game && canShowHand && !temporaryTrick && !forced && !asking && !pickingClaim ? queuedPlay(game, activeQueued, game.currentActor) : undefined;
  useEffect(() => {
    if (!queuedNow || !game) return;
    const turnState = game;
    const timer = window.setTimeout(() => {
      const result = applyAction(turnState, { type: "play", seat: turnState.currentActor, card: queuedNow });
      if (result.ok) setGame((current) => current === turnState ? result.state : current);
    }, FORCED_PLAY_MS);
    return () => window.clearTimeout(timer);
  }, [queuedNow, game]);

  useDismiss(shownExplanation !== undefined, (target) => !!target.closest(".seat-auction-call, .call-meaning"), () => setExplainedCall(undefined));

  function toggleHints() {
    const next = !hintsOn;
    setHintsOn(next);
    setExplainedCall(undefined);
    try { persistence.storage.setItem(hintsStorageKey, next ? "on" : "off"); } catch { /* the choice just won't be remembered */ }
  }

  function toggleForcedPlay() {
    const next = !forcedPlayOn;
    setForcedPlayOn(next);
    try { persistence.storage.setItem(forcedPlayStorageKey, next ? "on" : "off"); } catch { /* the choice just won't be remembered */ }
  }

  function chooseHandLayout(next: HandLayout) {
    setHandLayout(next);
    saveHandLayout(persistence.storage, next);
  }

  function chooseScoring(next: ScoringFormat) {
    setScoring(next);
  }
  const phaseLabel = shownGame?.phase === "complete" ? "Hand complete" : "Passed out";
  const displayedTrick = lastTrickOpen
    ? shownGame?.completedTricks.at(-1) ?? []
    : !isReviewing && temporaryTrick?.handId === currentHandId
      ? temporaryTrick.cards
      : shownGame?.currentTrick ?? [];

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || frozen || autoStarted.current) return;
    autoStarted.current = true;
    if ((game?.phase !== "auction" && game?.phase !== "contract-choice" && game?.phase !== "play") || game.mode !== gameMode) void startHand();
    // Resume an unfinished hand only when it matches the mode just selected in the lobby.
  }, []);

  async function startHand() {
    if (replayPendingRef.current) return;
    const count = handsStarted + 1;
    // Rubber deals rotate the dealer and take vulnerability from games won; a finished rubber starts a new one.
    const rubberDeal = () => scoring === "rubber" ? nextRubberDeal(rubberRef.current, dealer, maxHands ?? 0) : undefined;
    let replay: Awaited<ReturnType<typeof fetchReplay>>;
    if (count % REPLAY_FREQUENCY === 0) {
      const handBefore = currentHandIdRef.current;
      replayPendingRef.current = true;
      setReplayPending(true);
      const requested = rubberDeal()?.vulnerability;
      replay = await fetchReplay(requested);
      replayPendingRef.current = false;
      setReplayPending(false);
      // Another hand was started meanwhile (an import, a board set): it stands.
      if (currentHandIdRef.current !== handBefore) return;
      // A game won meanwhile changed the rubber's vulnerability, which the replay's field was scored at.
      if (rubberDeal()?.vulnerability !== requested) replay = undefined;
    }
    const next = rubberDeal();
    const nextSingleDealer = count === 1 || dealer !== game?.dealer
      ? dealer
      : gameMode === "minibridge"
        ? SEATS[SEATS.indexOf(dealer) % 2 === 0 ? SEATS.indexOf(dealer) + 1 : SEATS.indexOf(dealer) - 1]!
        : SEATS[(SEATS.indexOf(dealer) + 1) % SEATS.length]!;
    const id = createHandId();
    if (next) setRubber({ ...next.rubber, activeHandId: id });
    setHandsStarted(count);
    setCurrentHandId(id);
    let nextGame = createGameState({
      deal: replay?.record.deal ?? deal(),
      dealer: replay?.record.dealer ?? next?.dealer ?? (scoring === "single" ? nextSingleDealer : dealer),
      vulnerability: next?.vulnerability ?? replay?.record.vulnerability ?? vulnerability,
      mode: gameMode
    });
    // In solo MiniBridge the player must always have a hand to play. Keep the
    // automatic HCP declaring side in core and multiplayer, but make the
    // player's partnership the declaring side for solo deals against bots.
    if (playAgainstBots && nextGame.phase === "contract-choice") {
      const humanSide = [userSeat, partnerOf(userSeat)] as const;
      const inDealerOrder = [...SEATS.slice(SEATS.indexOf(nextGame.dealer)), ...SEATS.slice(0, SEATS.indexOf(nextGame.dealer))];
      const declarer = inDealerOrder.find((seat) => humanSide.includes(seat) &&
        nextGame.highCardPoints![seat] === Math.max(...humanSide.map((member) => nextGame.highCardPoints![member])))!;
      nextGame = { ...nextGame, currentActor: declarer };
    }
    if (nextGame.phase === "contract-choice") {
      const declarer = nextGame.currentActor;
      const dummy = partnerOf(declarer);
      const choice = chooseMiniBridgeContract(nextGame.hands[declarer], nextGame.hands[dummy], nextGame.highCardPoints![declarer] + nextGame.highCardPoints![dummy]);
      const selected = applyAction(nextGame, { type: "chooseContract", seat: declarer, ...choice });
      if (selected.ok) nextGame = selected.state;
    }
    if (scoring === "single") setDealer(nextGame.dealer);
    setGame(nextGame);
    setCurrentPbnMetadata(undefined);
    setBoardSet(undefined);
    setCurrentRecord(replay?.record);
    setAuctionShown(false);
    setReviewHandId(undefined);
    setOriginal(undefined);
    setMessage("");
  }

  function rememberBoardSet(entry: BoardSetLibraryEntry): boolean {
    const result = upsertBoardSetLibrary(boardSetLibrary, entry);
    setBoardSetLibrary(result.entries);
    return result.stored;
  }

  function boardSetEntry(set: BoardSet, progress: number, completed = false): BoardSetLibraryEntry {
    return { id: set.id ?? createBoardSetId(), name: set.name, records: set.records, progress, completed };
  }

  // A board of an imported set is dealt as recorded; it stays out of the rubber and leaves the next-deal settings alone.
  function startBoard(set: BoardSet) {
    const identified = { ...set, id: set.id ?? createBoardSetId() };
    const stored = rememberBoardSet(boardSetEntry(identified, identified.position));
    const record = identified.records[identified.position]!;
    setCurrentHandId(createHandId());
    setGame(createGameState({ deal: record.deal, dealer: record.dealer, vulnerability: record.vulnerability }));
    setCurrentRecord(record);
    setBoardSet(identified);
    setCurrentPbnMetadata(undefined);
    setAuctionShown(false);
    setReviewHandId(undefined);
    setOriginal(undefined);
    setDialog(undefined);
    if (!stored) setMessage("This board set exceeds the local library limit; it is available only while active.");
    else setMessage("");
  }

  function importHand(contents = pbnInput, usebioContents?: string) {
    const backup = parseBoardSetBackup(contents);
    if (backup) {
      const stored = rememberBoardSet(backup);
      setPbnInput("");
      setMessage(stored ? `Imported ${backup.name} into Recent hands.` : "This board set exceeds the local library limit and could not be stored.");
      return;
    }
    const isLin = !/^\s*\[Dealer\b/im.test(contents) && /\b(?:pn|qx|md)\|/i.test(contents);
    const importedSet = usebioContents
      ? boardSetFromPbnAndUsebio(contents, usebioContents)
      : isLin ? boardSetFromLin(contents) : boardSetFromPbn(contents);
    const { set, skipped, boards } = importedSet;
    if (set && (isBoardSetFile(set) || usebioContents !== undefined)) {
      startBoard(set);
      setPbnInput("");
      const messages = [
        ...(skipped ? ["Skipped " + skipped + " board(s) that could not be read."] : []),
        ...("diagnostics" in importedSet ? importedSet.diagnostics as readonly string[] : [])
      ];
      setMessage(messages.join(" "));
      return;
    }
    const board = boards[0];
    const diagnostic = board?.diagnostics.find((entry) => entry.severity === "error");
    if (!board?.deal || !board.dealer || diagnostic) {
      setMessage(`Cannot import ${isLin ? "LIN" : "PBN"}: ${diagnostic?.message ?? "include a valid deal and dealer"}`);
      return;
    }
    let imported = createGameState({ deal: board.deal, dealer: board.dealer, vulnerability: board.vulnerability ?? "None" });
    for (const action of board.actions) {
      const result = applyAction(imported, action);
      if (!result.ok) {
        setMessage(`Cannot import ${isLin ? "LIN" : "PBN"}: ${result.error.message}`);
        return;
      }
      imported = result.state;
    }
    setCurrentHandId(createHandId());
    setGame(imported);
    setBoardSet(undefined);
    setCurrentRecord(undefined);
    setAuctionShown(false);
    setCurrentPbnMetadata({ tags: board.tags, comments: board.comments });
    setDialog(undefined);
    setDealer(board.dealer);
    setVulnerability(board.vulnerability ?? "None");
    setReviewHandId(undefined);
    setOriginal(undefined);
    setPbnInput("");
    setMessage(skipped ? `Skipped ${skipped} board(s) that could not be read.` : "");
  }

  function advanceBoardSet() {
    if (!boardSet) return;
    const nextPosition = boardSet.position + 1;
    const completed = nextPosition >= boardSet.records.length;
    const entry = boardSetEntry(boardSet, completed ? boardSet.records.length : nextPosition, completed);
    const stored = rememberBoardSet(entry);
    if (completed) setBoardSet(undefined);
    else startBoard({ ...boardSet, position: nextPosition });
    if (!stored) setMessage("Board set progress could not be saved because the local library limit was reached.");
  }

  function finishBoardSet() {
    if (!boardSet) return;
    const stored = rememberBoardSet(boardSetEntry(boardSet, boardSet.records.length, true));
    setBoardSet(undefined);
    if (!stored) setMessage("Board set progress could not be saved because the local library limit was reached.");
  }

  function resumeBoardSet(entry: BoardSetLibraryEntry, restart = false) {
    const position = restart || entry.completed ? 0 : Math.min(entry.progress, entry.records.length - 1);
    startBoard({ id: entry.id, name: entry.name, records: entry.records, position });
  }

  function deleteBoardSet(entry: BoardSetLibraryEntry) {
    setBoardSetLibrary((items) => items.filter((item) => item.id !== entry.id));
    if (boardSet?.id === entry.id) setBoardSet(undefined);
  }

  async function exportBoardSet(entry: BoardSetLibraryEntry) {
    const contents = serializeBoardSetBackup(entry);
    const fileName = `${entry.name.replace(/[^\w.-]+/g, "-") || "board-set"}.json`;
    if (isNativeClient()) {
      try { await savePbnFile(fileName, contents); } catch (error) {
        setMessage(`Cannot export board set: ${error instanceof Error ? error.message : String(error)}`);
      }
      return;
    }
    const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function choosePbnFile() {
    if (!isNativeClient()) {
      pbnFileInput.current?.click();
      return;
    }
    try {
      const files = await openHandFiles();
      if (!files?.length) return;
      const pbn = files.find((file) => /\.(?:pbn|lin|txt)$/i.test(file.name));
      const usebio = files.find((file) => /\.xml$/i.test(file.name));
      const backup = files.find((file) => /\.json$/i.test(file.name));
      if (usebio && pbn) importHand(pbn.contents, usebio.contents);
      else if (backup) importHand(backup.contents);
      else if (pbn) importHand(pbn.contents);
      else setMessage("Choose a PBN or LIN hand record, or choose a PBN and USEBIO XML pair.");
    } catch (error) {
      setMessage(`Cannot open hand record: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function importSelectedPbnFile(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    try {
      const pbn = files.find((file) => /\.(?:pbn|lin|txt)$/i.test(file.name));
      const usebio = files.find((file) => /\.xml$/i.test(file.name));
      const backup = files.find((file) => /\.json$/i.test(file.name));
      if (usebio && pbn) importHand(await pbn.text(), await usebio.text());
      else if (backup) importHand(await backup.text());
      else if (pbn) importHand(await pbn.text());
      else setMessage("Choose a PBN or LIN hand record, or choose a PBN and USEBIO XML pair.");
    } catch (error) {
      setMessage(`Cannot open hand record: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      input.value = "";
    }
  }

  function submitAction(action: Parameters<typeof applyAction>[1]) {
    if (!game || isReviewing) return;
    const result = applyAction(game, action);
    if (result.ok) {
      setGame(result.state);
      setMessage("");
    } else {
      setMessage(result.error.message);
    }
  }

  function takeBack() {
    if (!game || game.history.cursor === 0) return;
    setBotsFinishHandId(undefined);
    setQueued(undefined);
    const previous = undoAction(game);
    setTakenBackTo(previous);
    setGame(previous);
    setMessage("");
  }

  function openReview(hand: SavedHand) {
    setDialog(undefined);
    setReviewHandId(hand.id);
    setOriginal(undefined);
    setReviewCursor(0);
    setLastTrickOpen(false);
    setMessage("");
  }

  function replaySavedDeal(hand: SavedHand) {
    const attempts = soloData.completedHands.filter((candidate) => candidate.game.score && candidate.game.dealer === hand.game.dealer &&
      candidate.game.vulnerability === hand.game.vulnerability && SEATS.every((seat) =>
        candidate.game.initialDeal[seat].map(cardId).sort().join(",") === hand.game.initialDeal[seat].map(cardId).sort().join(",")));
    const record: HandRecord = {
      board: hand.name ?? savedHandName(hand),
      event: PREVIOUS_ATTEMPTS,
      scoring: "MP",
      dealer: hand.game.dealer,
      vulnerability: hand.game.vulnerability,
      deal: hand.game.initialDeal,
      field: attempts.map(({ game: previous }) => ({
        nsScore: previous.score!.score,
        contract: contractPbnText(previous.contract),
        ...(previous.contract ? { declarer: previous.contract.declarer } : {}),
        tricks: previous.score!.tricksTaken,
        multiplicity: 1,
        artificial: false
      }))
    };
    setCurrentHandId(createHandId());
    let again = createGameState({ deal: hand.game.initialDeal, dealer: hand.game.dealer, vulnerability: hand.game.vulnerability, mode: hand.game.mode ?? "auction" });
    // MiniBridge has no auction, so the same side plays the same contract again.
    if (again.phase === "contract-choice" && hand.game.contract) {
      const { declarer, level, strain } = hand.game.contract;
      const chosen = applyAction({ ...again, currentActor: declarer }, { type: "chooseContract", seat: declarer, level, strain });
      if (chosen.ok) again = chosen.state;
    }
    setGame(again);
    setCurrentPbnMetadata(undefined);
    setCurrentRecord(record);
    setBoardSet(undefined);
    setDialog(undefined);
    setReviewHandId(undefined);
    setOriginal(undefined);
    setAuctionShown(false);
    setMessage("");
  }

  function canReplaySavedDeal(hand: SavedHand) {
    const invalidated = hand.record?.invalidated || hand.record?.flags?.some((flag) => flag.toLowerCase() === "invalidated");
    return !!hand.game.score && !hand.pbnMetadata && !invalidated &&
      (!hand.record || !!hand.record.replay || hand.record.event === PREVIOUS_ATTEMPTS);
  }

  function removeHand(id: string) {
    setSoloData(deleteSavedHand(persistence.storage, id));
  }

  async function downloadHand(id: string) {
    const hand = newestHands(soloData.completedHands).find((candidate) => candidate.id === id);
    if (!hand) return;
    const flags = hand.pbnMetadata?.flags ?? hand.record?.flags;
    const contents = exportPbn({
      dealer: hand.game.dealer,
      vulnerability: hand.game.vulnerability,
      actions: hand.game.history.actions,
      deal: hand.game.initialDeal,
      ...hand.pbnMetadata,
      miniBridge: hand.game.mode === "minibridge" || !!hand.miniBridge || !!hand.pbnMetadata?.miniBridge,
      ...((hand.pbnMetadata?.invalidated ?? hand.record?.invalidated) ? { invalidated: true } : {}),
      ...(flags ? { flags } : {})
    });
    if (!contents) return;
    if (isNativeClient()) {
      try {
        await savePbnFile(`contractplay-${id}.pbn`, contents);
      } catch (error) {
        setMessage(`Cannot export PBN file: ${error instanceof Error ? error.message : String(error)}`);
      }
      return;
    }
    if (typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `contractplay-${id}.pbn`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function downloadAllHands() {
    const contents = recentHands.map((hand) => {
      const flags = hand.pbnMetadata?.flags ?? hand.record?.flags;
      return exportPbn({
        dealer: hand.game.dealer,
        vulnerability: hand.game.vulnerability,
        actions: hand.game.history.actions,
        deal: hand.game.initialDeal,
        ...hand.pbnMetadata,
        miniBridge: hand.game.mode === "minibridge" || !!hand.miniBridge || !!hand.pbnMetadata?.miniBridge,
        tags: [
          ...(hand.pbnMetadata?.tags ?? []),
          { name: "ContractPlayHandId", value: hand.id },
          { name: "ContractPlayHandName", value: savedHandName(hand) },
          { name: "ContractPlaySavedAt", value: hand.savedAt },
          ...(hand.record?.event ? [{ name: "Event", value: hand.record.event }] : []),
          ...(hand.record?.board ? [{ name: "Board", value: hand.record.board }] : []),
          ...(hand.record?.scoring ? [{ name: "Scoring", value: hand.record.scoring }] : [])
        ],
        ...((hand.pbnMetadata?.invalidated ?? hand.record?.invalidated) ? { invalidated: true } : {}),
        ...(flags ? { flags } : {})
      });
    }).filter(Boolean).join("\n\n");
    if (!contents) return;
    if (isNativeClient()) {
      try { await savePbnFile("contractplay-all-hands.pbn", contents); }
      catch (error) { setMessage(`Cannot export PBN file: ${error instanceof Error ? error.message : String(error)}`); }
      return;
    }
    if (typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "contractplay-all-hands.pbn";
    link.click();
    URL.revokeObjectURL(url);
  }

  const handCount = reviewedGame?.history.actions.length ?? 0;

  function viewOriginal(record: HandRecord) {
    const originalGame = replayOriginal(record);
    if (!originalGame) return;
    setOriginal({ game: originalGame, returnCursor: reviewCursor });
    setReviewCursor(0);
    setMessage("");
  }

  function exitReview() {
    setReviewHandId(undefined);
    setLastTrickOpen(false);
  }

  function backToResult() {
    if (original) setReviewCursor(original.returnCursor);
    setOriginal(undefined);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setDialog(undefined); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const online = serviceUrl() !== undefined;
  const goOnline = () => { location.hash = "#/online"; };
  const openFeedback = () => {
    if (!serviceUrl()) { setMessage("Feedback is unavailable in this build."); return; }
    if (!shownGame) return;
    setFeedbackDiagnostics(soloFeedbackDiagnostics(shownGame, soloData.handsStarted ?? 1, boardSet ? boardSet.position + 1 : undefined));
    setFeedbackScreenshot(undefined);
    void captureTableScreenshot().then((screenshot) => {
      setFeedbackScreenshot(screenshot);
      setDialog("feedback");
    });
  };
  const closeFeedback = () => { setDialog(undefined); setFeedbackDiagnostics(undefined); setFeedbackScreenshot(undefined); };
  const rubberSummary = summarizeRubber(rubber);
  const rubberUnderway = !!rubber.lastDealer && !rubberSummary.wonOn;
  const rubberVictorySide = rubberSummary.winner;
  const rubberVictoryHand = rubberSummary.wonOn;
  const [rubberVictoryVisible, setRubberVictoryVisible] = useState(false);
  const rubberVictoryDismissedFor = useRef<string | undefined>(undefined);
  const dealSettings = <>
    <label>Scoring<select aria-label="Scoring" value={scoring} onChange={(event) => chooseScoring(event.target.value as ScoringFormat)}><option value="rubber">Rubber bridge</option><option value="single">Single deals</option></select></label>
    {scoring === "rubber" ? <RubberLimit value={rubberUnderway ? rubber.maxHands : maxHands}
      minimum={rubberUnderway ? rubber.hands.filter(hand => !hand.invalidated).length + 1 : 1}
      onChange={limit => {
        setMaxHands(limit);
        if (rubberUnderway) setRubber(current => {
          const next = { ...current };
          if (limit) next.maxHands = limit;
          else delete next.maxHands;
          return next;
        });
      }} /> : null}
    {scoring === "single" || !rubberUnderway ? <label>{scoring === "rubber" ? "First dealer" : "Dealer"}<select aria-label="Dealer" value={dealer} onChange={(event) => setDealer(event.target.value as Seat)}>{seats.map((seat) => <option key={seat} value={seat}>{seatNames[seat]}</option>)}</select></label> : null}
    {scoring === "single" ? <label>Vulnerability<select aria-label="Vulnerability" value={vulnerability} onChange={(event) => setVulnerability(event.target.value as Vulnerability)}>{vulnerabilities.map((value) => <option key={value} value={value}>{value === "None" ? "None" : value === "Both" ? "Both" : `${value} vulnerable`}</option>)}</select></label> : null}
    <label>Opponents<select aria-label="Opponents" value={playAgainstBots ? "bots" : "manual"} onChange={(event) => setPlayAgainstBots(event.target.value === "bots")}><option value="manual">Manual table</option><option value="bots">Bots</option></select></label>
    {playAgainstBots ? <><label>Your seat<select aria-label="Your seat" value={userSeat} onChange={(event) => setUserSeat(event.target.value as Seat)}>{seats.map((seat) => <option key={seat} value={seat}>{seatNames[seat]}</option>)}</select></label><BotCastFields cast={cast} onChange={setCast} records={castRecords} own={ownCharacters} onOwnChange={saveOwn} initialEditing={preview?.editingCharacter} />{castHasCustom(cast, ownCharacters) ? <><label>Bot skill<select aria-label="Bot skill" value={botSkill} onChange={(event) => setBotSkill(event.target.value as SkillLevel)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="expert">Expert</option></select></label><label>Bot aggressiveness<select aria-label="Bot aggressiveness" value={botAggression} onChange={(event) => setBotAggression(event.target.value as Aggression)}>{aggressionOptions}</select></label>{benchmarkPractice || gameMode === "minibridge" ? null : <CustomEngineField value={customEngine} onChange={setCustomEngine} {...(preview ? { check: async () => true } : {})} />}</> : null}<label>Bot bidding style<select aria-label="Bot bidding style" value={biddingStyle} onChange={(event) => setBiddingStyle(event.target.value as "SAYC" | "2/1")}><option value="SAYC">Basic SAYC</option><option value="2/1">Basic 2/1</option></select></label><label>Expert bots<select aria-label="Expert bots" value={botEngine} onChange={(event) => setBotEngine(event.target.value as BotEngine)}>{botEngineOptions}</select></label></> : null}
    <UserPreferences handLayout={handLayout} onHandLayout={chooseHandLayout} oneTap={!confirmCallsOn}
      onOneTap={(oneTap) => { const next = !oneTap; setConfirmCallsOn(next); saveConfirmCalls(persistence.storage, next); }}
      biddingHistoryOrder={biddingHistoryOrder} onBiddingHistoryOrder={(next: BiddingHistoryOrder) => { setBiddingHistoryOrder(next); saveBiddingHistoryOrder(persistence.storage, next); }} />
    <label className="setup-check"><input type="checkbox" checked={hintsOn} onChange={toggleHints} />Show hints while bidding and playing</label>
    <label className="setup-check"><input type="checkbox" checked={forcedPlayOn} onChange={toggleForcedPlay} />Play forced cards automatically</label>
  </>;
  const pbnImportForm = <details className="pbn-import">
      <summary>Import a PBN deal</summary>
    <form onSubmit={(event) => { event.preventDefault(); importHand(); }}>
      <label htmlFor="pbn-input">PBN deal</label>
      <p>Select a PBN and USEBIO XML file together to compare a club traveller with its boards.</p>
      <input ref={pbnFileInput} aria-label="Hand records and optional USEBIO results" type="file" accept=".pbn,.lin,.xml,.txt,.json,text/plain,application/xml,application/json" multiple onChange={(event) => { void importSelectedPbnFile(event); }} hidden />
      <button className="secondary-button" type="button" onClick={() => { void choosePbnFile(); }}>Choose file</button>
      <textarea id="pbn-input" value={pbnInput} onChange={(event) => setPbnInput(event.target.value)} placeholder={'[Dealer "N"]\n[Vulnerable "None"]\n[Deal "N:..."]'} />
      <button className="secondary-button" type="submit">Import hand</button>
    </form>
    <p>Practice with the <a className="secondary-button" href={sampleBoardSetUrl} download="bridge-training-ruffing-short-hand-level-1.pbn">8-board CC0 sample set</a> from <a href="https://www.bridge-training.com/en/themes/short-hand-ruff/">Bridge Training</a>.</p>
  </details>;
  // Account caches can hold the same table hand; list it once while retaining each owner's retry copy.
  const recentHands = newestHands(soloData.completedHands).filter((hand, index, hands) => hands.findIndex(candidate => candidate.id === hand.id) === index);
  const recentHandsPanel = <section className="recent-panel" aria-label="Recent hands">
    <div className="section-heading"><h2>Recent hands</h2><span className="auction-count">{recentHands.length}</span></div>
    {dialog === "hands" && <RepeatProgress hands={soloData.completedHands.filter(hand => hand.onlineHistory?.ownerPlayerId === accountPlayerId)} />}
    {recentHands.length > 1 ? <><button className="secondary-button" type="button" onClick={() => { void downloadAllHands(); }}>Export all hands as PBN</button><p className="quiet-copy">Exports all {recentHands.length} hands currently saved here, including metadata.</p></> : null}
    {/* The latest day starts open; the others open on demand. */}
    {recentHands.length ? groupByDay(recentHands).map((day, index) => <details key={day.key} className="recent-day" open={index === 0}>
      <summary>{day.label}<span>{day.hands.length} {day.hands.length === 1 ? "hand" : "hands"}</span></summary>
      <ul className="recent-list" aria-label={day.label}>{day.hands.map((hand) => <li key={hand.id}>
      <button className="review-link" aria-label={`Review ${savedHandName(hand)}, played ${playedOn(hand)}`} onClick={() => openReview(hand)}><strong>{savedHandName(hand)}</strong><span>Played {playedAt(hand)}</span></button>
      <div className="recent-actions">{canReplaySavedDeal(hand) ? <button onClick={() => replaySavedDeal(hand)} aria-label={`Play this deal again from ${savedHandName(hand)}`}>Play this deal again</button> : null}<button onClick={() => downloadHand(hand.id)} aria-label={`Export PBN of ${savedHandName(hand)}`}>Export PBN</button><button onClick={() => removeHand(hand.id)} aria-label={`Delete ${savedHandName(hand)}`}>Delete</button></div>
    </li>)}</ul></details>) : <p className="quiet-copy">Finished hands will be saved here for review.</p>}
    {partnerRecords.length ? <details className="recent-day"><summary>Your partners<span>{partnerRecords.length}</span></summary><ul className="recent-list partner-results" aria-label="Your partners">{partnerRecords.map((stats) =>
      <li key={stats.partner}><div className="review-link"><strong>{castMemberName(stats.partner, ownCharacters, partnerResults)}</strong>
        <span>{partnerSummary(stats)}{stats.declared ? ` · made ${stats.made} of ${stats.declared} contracts you declared` : ""}{editedNote(stats.partner, ownCharacters, partnerResults)}</span></div></li>)}</ul></details> : null}
    {castRecords.opponents.length ? <details className="recent-day"><summary>Your opponents<span>{castRecords.opponents.length}</span></summary><ul className="recent-list partner-results" aria-label="Your opponents">{castRecords.opponents.map((stats) =>
      <li key={stats.opponent}><div className="review-link"><strong>{castMemberName(stats.opponent, ownCharacters, partnerResults)}</strong><span>{opponentSummary(stats)}{editedNote(stats.opponent, ownCharacters, partnerResults)}</span></div></li>)}</ul></details> : null}
    {boardSetLibrary.length ? <><h3>Imported board sets</h3><ul className="recent-list">{boardSetLibrary.map((entry) => <li key={entry.id}>
      <div className="review-link"><strong>{entry.name}</strong><span>{entry.completed ? `Complete · ${entry.records.length} boards` : `${entry.progress} of ${entry.records.length} played`}</span></div>
      <div className="recent-actions"><button type="button" onClick={() => resumeBoardSet(entry)}>Resume</button><button type="button" onClick={() => resumeBoardSet(entry, true)}>Restart</button><button type="button" onClick={() => { void exportBoardSet(entry); }}>Export backup</button><button type="button" onClick={() => deleteBoardSet(entry)}>Delete</button></div>
    </li>)}</ul></> : null}
  </section>;
  const fullscreenButton = <><FullscreenButton fullscreen={fullscreen} onToggle={toggleFullscreen} /><ReloadButton /></>;
  const version = <span className="header-version">Version {__CONTRACTPLAY_VERSION__}</span>;
  const dialogTitles: Record<MenuDialog, string> = { settings: "Settings", rubber: "Scores", hands: "Recent hands", about: "ContractPlay", feedback: "Send feedback" };
  // The scorecard calls the user's partnership "We" against bots; otherwise the compass sides.
  const sideNames = playAgainstBots ? weTheySideNames(userSeat === "north" || userSeat === "south" ? "NS" : "EW") : compassSideNames;
  const inRubber = !isReviewing && !!currentHandId && rubber.activeHandId === currentHandId;
  const scorecardClosed = !!currentHandId && closedScorecard === currentHandId;
  const rubberVictoryPhase = shownGame?.phase;
  useEffect(() => {
    const resultVisible = inRubber && rubberVictoryPhase === "complete" && !!rubberVictorySide && rubberVictoryHand === currentHandId &&
      !isReviewing && !scorecardClosed && !lastTrickOpen && temporaryTrick?.handId !== currentHandId;
    if (!resultVisible || !currentHandId || !rubberVictorySide) {
      setRubberVictoryVisible(false);
      return;
    }
    const key = `${currentHandId}:${rubberVictorySide}`;
    if (rubberVictoryDismissedFor.current === key) return;
    setRubberVictoryVisible(true);
    const timer = window.setTimeout(() => {
      rubberVictoryDismissedFor.current = key;
      setRubberVictoryVisible(false);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [currentHandId, inRubber, isReviewing, lastTrickOpen, rubberVictoryHand, rubberVictorySide, rubberVictoryDismissedFor, rubberVictoryPhase, scorecardClosed, temporaryTrick]);
  const rubberVictoryPlayers = rubberVictorySide
    ? (rubberVictorySide === "NS" ? ["north", "south"] as const : ["east", "west"] as const)
      .map((seat) => playAgainstBots && seat === userSeat ? "You" : playAgainstBots ? castCharacterAt(cast, seat, userSeat, ownCharacters)?.name ?? seatNames[seat] : seatNames[seat])
    : [];
  const cardHands = handsOnCard(rubber, rubberSummary);
  const menuDialog = dialog === "feedback" && feedbackDiagnostics && serviceUrl()
    ? <FeedbackDialog baseUrl={serviceUrl()!} diagnostics={feedbackDiagnostics}
      {...(feedbackScreenshot ? { screenshot: feedbackScreenshot } : {})} onClose={closeFeedback} />
    : dialog === "about" ? <AboutDialog onClose={() => setDialog(undefined)} />
    : dialog ? <div className="about-backdrop" onClick={() => setDialog(undefined)}>
    <section ref={focusDialog} tabIndex={-1} className="about-dialog menu-dialog" role="dialog" aria-modal="true" aria-label={dialogTitles[dialog]} onClick={(event) => event.stopPropagation()}>
      {/* Recent hands keeps its own heading, with the count of saved hands. */}
      {dialog === "hands" ? null : <h2>{dialogTitles[dialog]}</h2>}
      {dialog === "settings" ? <>
        <p className="quiet-copy">Scoring, dealer, and vulnerability apply from the next deal.</p>
        <section className="menu-settings" aria-label="Next deal settings">{dealSettings}</section>
      </> : null}
      {dialog === "rubber" ? <section className="rubber-menu" aria-label="Rubber">
        <Scorecard summary={rubberSummary} hands={cardHands} names={sideNames}
          actions={<button className="secondary-button" type="button" onClick={() => { setDialog(undefined); setRubber(emptyRubber()); }}>Start a new rubber</button>} />
      </section> : null}
      {dialog === "hands" ? <>{recentHandsPanel}{pbnImportForm}</> : null}
      <button className="primary-button" type="button" onClick={() => setDialog(undefined)}>Close</button>
    </section>
  </div> : null;

  if (!shownGame) {
    return (
      <main className="app-shell">
        <section className="empty-table" aria-label="New deal">
          <div className="start-bar"><ContractPlayBrand /><span className="table-tools-row">{version}{fullscreenButton}</span></div>
          <div className="setup-controls">{dealSettings}</div>
          <button className="primary-button" disabled={replayPending} onClick={startHand}>Start a new hand</button>
          {online ? <button className="secondary-button" type="button" onClick={goOnline}>Lobby</button> : null}
          {soloData.completedHands.length || boardSetLibrary.length || partnerResults.length ? <button className="secondary-button" type="button" onClick={() => setDialog("hands")}>Recent hands</button> : null}
          {pbnImportForm}
        </section>
        {message ? <p className="error-message" role="alert">{message}</p> : null}
        {menuDialog}
      </main>
    );
  }

  const phase = shownGame.phase;
  const contract = shownGame.contract;
  const liveTurn = phase === "auction" || phase === "contract-choice" || phase === "play";
  const canAct = canShowHand && !!game && !!actor;
  // The seat drawn at the bottom edge: the user against bots (or, once dummy is down, the bot partner's declaring hand
  // they play). At a manual table it is the player to act, who sees the table as they would online, or declarer while
  // their side plays (so dummy faces them); with nobody to act, declarer or South.
  const bottomSeat: Seat = playAgainstBots ? bottomSeatFor(shownGame, userSeat, true)
    : canAct && !(contract && samePartnership(actor, contract.declarer)) ? actor
    : contract ? contract.declarer : "south";
  const showBottomHand = playAgainstBots || isReviewing || botsFinishing;
  const showMiniBridgeDummy = (canAct || (isReviewing && !playAgainstBots)) && phase === "contract-choice";
  // The hand whose points the hints show during the auction: the acting hand, or the one at the bottom edge.
  const auctionHandSeat: Seat | undefined = canAct ? actor : showBottomHand ? bottomSeat : undefined;
  const showCalls = phase !== "play" || auctionShown;
  const reviewedClaim = reviewedGame && reviewCursor > 0 ? reviewedGame.history.actions[reviewCursor - 1] : undefined;
  const statusText = reviewedGame
    ? reviewedClaim?.type === "claim" && contract
      ? claimText(reviewedClaim, contract.declarer, remainingTricks(reviewedGame))
      : `${original ? "Original play: action" : "Reviewing action"} ${reviewCursor} of ${handCount}`
    : liveTurn && activeQueued && !canAct ? `Queued: ${cardLabel(activeQueued.card)}`
    // Against bots, your own turns read as they do online.
    : liveTurn && playAgainstBots && canAct ? (phase === "auction" ? "Your call" : phase === "contract-choice" ? "Choose your contract" : actor === userSeat ? "Your play" : actor === contract?.declarer ? "Play declarer's hand" : "Play from dummy")
    : liveTurn ? `${botsFinishing || (playAgainstBots && shownActor !== userSeat && !userControlsDeclaringSide) ? `${castCharacterAt(cast, shownActor!, userSeat, ownCharacters)?.name ?? "Bot"} · ` : ""}${seatNames[shownActor!]} to ${phase === "auction" ? "bid" : phase === "contract-choice" ? "choose a contract" : "play"}` : phaseLabel;

  // The same game menu as at an online table: the hand's actions first, then this device's settings and hands, and
  // dealing again (which abandons a hand in progress) set apart at the end.
  const handLive = !isReviewing && liveTurn;
  // The live hand counts towards the rubber when it was dealt for it, whatever the scoring choice for the next deal.
  const menuItems: GameMenuItem[] = isReviewing ? [
    original
      ? { id: "exit-review", label: "Back to your result", onSelect: backToResult }
      : { id: "exit-review", label: "Exit review", onSelect: exitReview },
    { id: "hands", label: "Recent hands", onSelect: () => setDialog("hands") },
    { id: "feedback", label: "Feedback", onSelect: openFeedback },
    { id: "about", label: "About ContractPlay", onSelect: () => setDialog("about") }
  ] : [
    ...(benchmarkPractice && onExitBenchmarkPractice ? [{ id: "benchmark-return", label: "Return to benchmark replay", onSelect: onExitBenchmarkPractice }] : []),
    ...(online ? [{ id: "online", label: "Back to lobby", title: "Go to the online lobby; this hand is kept for later", onSelect: goOnline }] : []),
    ...(claimSeat !== undefined && !soloClaimPending && !pickingClaim ? [{ id: "claim", label: "Claim", title: "Claim some or all of the remaining tricks", onSelect: () => setClaimPickedAt(game) }] : []),
    ...(handLive && !botsFinishing ? [{ id: "auto-play", label: "Auto play this hand",
      title: "A bot makes your calls and plays your cards until this hand ends, then you play again", onSelect: () => setBotsFinishHandId(currentHandId) }] : []),
    ...(benchmarkPractice ? [] : [{ id: "settings", label: "Settings", title: "Scoring, deal, cards, bidding, and hints", onSelect: () => setDialog("settings") }]),
    ...(scoring === "rubber" || inRubber ? [{ id: "rubber", label: "Scores", title: "The rubber scorecard: above and below the line, games, totals, and the last hand's points", onSelect: () => setDialog("rubber") }] : []),
    // Online builds reach these from the lobby.
    ...(benchmarkPractice || online ? [] : [{ id: "hands", label: "Recent hands", title: "Review, export, or import hands", onSelect: () => setDialog("hands") }]),
    { id: "feedback", label: "Feedback", title: "Report a bug or request an enhancement", onSelect: openFeedback },
    { id: "about", label: "About ContractPlay", onSelect: () => setDialog("about") },
    ...(benchmarkPractice && onExitBenchmarkPractice ? [
      { id: "deal", label: "Finish practice", title: "Return to this benchmark replay", onSelect: onExitBenchmarkPractice }
    ] : boardSet ? [
      { id: "leave-set", label: "Leave the board set", title: "Stop playing this board set; this hand stays on the table", onSelect: () => setBoardSet(undefined) },
      boardSet.position + 1 < boardSet.records.length
        ? { id: "deal", label: "Next board", ...(handLive ? { tone: "danger" as const, title: "Abandon this board and play the next" } : {}), onSelect: advanceBoardSet }
        : { id: "deal", label: "Finish board set", title: "End the board set; this hand stays on the table", onSelect: finishBoardSet }
    ] : [
      { id: "deal", label: "Deal a new hand", disabled: replayPending, ...(handLive ? { tone: "danger" as const, title: "Abandon this hand and deal a new one" } : {}), onSelect: startHand }
    ])
  ];
  const tableTools = <>
    <div className="table-tools-icons">
      <GameMenu items={menuItems} defaultOpen={preview?.menuOpen ?? false} />
      {isReviewing ? null : <TakeBackButton disabled={!game || game.history.cursor === 0} title="undo the last call or card to choose again" onTakeBack={takeBack} />}
      {showAgreements ? <AgreementsButton disabled={!defenders.length || pickingClaim} onOpen={() => game && setAskingAt({ game })} /> : null}
    </div>
    <span className="table-tools-icons">{fullscreenButton}</span>
  </>;

  // At the end of a rubber hand the scorecard offers the next deal, or once the rubber is won, another rubber or the
  // online tables; Close puts it away to look at the cards (Scores in the menu brings it back).
  const replayable = boardSet ? undefined : soloData.completedHands.find((hand) => hand.id === currentHandId && canReplaySavedDeal(hand));
  const replayActions = !isReviewing && phase === "complete"
    ? <ReplayButton key={currentHandId} game={shownGame} bottomSeat={bottomSeat} biddingStyle={biddingStyle}
      onPlayYourself={replayable ? () => replaySavedDeal(replayable) : undefined} />
    : null;
  const scorecardActions = <>
    <div className="hand-actions" role="group" aria-label="Hand actions">
      <button className="primary-button" type="button" ref={focusDialog} disabled={replayPending} onClick={startHand}>{rubberSummary.wonOn ? "Play another rubber" : "Next deal"}</button>
      {replayActions}
      <button className="secondary-button" type="button" onClick={() => setClosedScorecard(currentHandId)}>Close</button>
    </div>
    {rubberSummary.wonOn && online ? <button className="secondary-button" type="button" onClick={goOnline}>Online tables</button> : null}
    {(() => {
      const saved = soloData.completedHands.find((hand) => hand.id === currentHandId);
      const invalidated = !!saved?.pbnMetadata?.invalidated || !!saved?.pbnMetadata?.tags?.some((tag) => tag.name.toLowerCase() === "invalidated" && tag.value.toLowerCase() === "yes") ||
        !!saved?.record?.invalidated || rubber.hands.some((hand) => hand.handId === currentHandId && hand.invalidated);
      return saved && !isReviewing && !invalidated
        ? <button className="secondary-button" type="button" onClick={() => {
          setCurrentPbnMetadata((metadata) => ({ ...metadata, invalidated: true }));
          setRubber((current) => ({ ...current, hands: current.hands.map((hand) => hand.handId === currentHandId ? { ...hand, invalidated: true } : hand) }));
        }}>Invalidate hand</button>
        : null;
    })()}
  </>;
  const duplicateScore = shownGame.score?.score ?? 0;
  // A board-set hand's result is set against the field; the original table's play is a review of its own, without one.
  const shownRecord = original ? undefined : selectedHand ? selectedHand.record : currentRecord;
  // While a board set is active, the result moves on through the set instead of dealing afresh.
  const nextButton = isReviewing ? null : benchmarkPractice && onExitBenchmarkPractice
    ? <button className="primary-button" type="button" onClick={onExitBenchmarkPractice}>Finish practice</button>
    : boardSet
    ? boardSet.position + 1 < boardSet.records.length
      ? <button className="primary-button" type="button" onClick={advanceBoardSet}>Next board</button>
      : <button className="primary-button" type="button" onClick={finishBoardSet}>Finish board set</button>
    : <button className="primary-button" type="button" disabled={replayPending} onClick={startHand}>Next deal</button>;
  const handOver = phase === "complete" || phase === "passed-out";
  const fieldResult = shownRecord ? <FieldResult
    record={shownRecord}
    nsScore={duplicateScore}
    showPoints={phase === "complete"}
    side={partnership(selectedHand?.playerSeat ?? (playAgainstBots ? userSeat : "south"))}
    {...(!isReviewing && boardSet ? { label: boardLabel(boardSet) } : shownRecord.event === PREVIOUS_ATTEMPTS ? { label: "Replay · does not count toward your scores" } : {})}
    actions={<>
      {handOver && replayOriginal(shownRecord) ? <button className="secondary-button" type="button" onClick={() => viewOriginal(shownRecord)}>View original play</button> : null}
      {handOver && !isReviewing && soloData.completedHands.some((hand) => hand.id === currentHandId) && !soloData.completedHands.find((hand) => hand.id === currentHandId)?.pbnMetadata?.invalidated && !currentRecord?.invalidated
        ? <button className="secondary-button" type="button" onClick={() => setCurrentPbnMetadata((metadata) => ({ ...metadata, invalidated: true }))}>Invalidate hand</button> : null}
      {replayActions}
      {nextButton}
    </>} /> : null;
  // A replayed rubber hand is still set against the deal's earlier results, above the scorecard.
  const replayResult = inRubber && currentRecord?.replay ? <FieldResult record={currentRecord} nsScore={duplicateScore} showPoints={phase === "complete"} side={partnership(playAgainstBots ? userSeat : "south")} /> : null;
  // The original table's result is marked as such, with the way back to the player's own result on it.
  const originalTag = original ? <p className="original-tag">At the original table</p> : null;
  const backButton = original ? <button className="primary-button" type="button" onClick={backToResult}>{selectedHand ? "Back to the review" : "Back to your result"}</button> : null;
  const tableOverlay = <>
    {phase === "complete" && shownGame.score && contract && !(inRubber && scorecardClosed) ? <section className={`score-panel ${inRubber ? "scorecard-panel" : ""} ${displayedTrick.length ? "score-panel-hidden" : ""}`} aria-label="Hand result">
      {rubberVictoryVisible ? <div className="rubber-victory-overlay" role="status" aria-label="Rubber victory">
        <strong>Rubber won</strong><span>{rubberVictoryPlayers.join(" & ")}</span>
      </div> : null}
      {originalTag}
      <h2>{contractText(contract)} by {seatNames[contract.declarer]}</h2>
      <ContractOutcome score={shownGame.score} />
      <HandRecordFlags metadata={selectedHand?.pbnMetadata ?? soloData.completedHands.find((hand) => hand.id === currentHandId)?.pbnMetadata} record={selectedHand?.record ?? currentRecord} />
      {shownGame.claim ? <p className="claim-line">{claimText(shownGame.claim, contract.declarer, remainingTricks(shownGame))}</p> : null}
      {inRubber ? <>{replayResult}<Scorecard summary={rubberSummary} hands={cardHands} names={sideNames} actions={scorecardActions} /></> : fieldResult ?? <>
        <p className="hand-points-line">{`${duplicateScore >= 0 ? "NS" : "EW"} +${Math.abs(duplicateScore)}`}</p>
        {(() => {
          const saved = soloData.completedHands.find((hand) => hand.id === currentHandId);
          const marked = saved?.pbnMetadata?.invalidated || saved?.pbnMetadata?.tags?.some((tag) => tag.name.toLowerCase() === "invalidated" && tag.value.toLowerCase() === "yes");
          return saved && !isReviewing && !marked ? <button className="secondary-button" type="button" onClick={() => setCurrentPbnMetadata((metadata) => ({ ...metadata, invalidated: true }))}>Invalidate hand</button> : null;
        })()}
        {replayActions}{nextButton}{backButton}
      </>}
    </section> : null}
    {phase === "passed-out" && !(inRubber && scorecardClosed) ? <section className={`score-panel ${inRubber ? "scorecard-panel" : ""}`} aria-label="Hand result">{originalTag}<h2>Passed out</h2>
      {inRubber ? <>{replayResult}<Scorecard summary={rubberSummary} hands={cardHands} names={sideNames} passedOut actions={scorecardActions} /></>
        : fieldResult ?? <>{nextButton}{backButton}</>}
    </section> : null}

    {isReviewing ? <div className="history-controls review-controls" role="group" aria-label="Review controls">
      <button className="secondary-button" aria-label="Previous action" disabled={reviewCursor === 0} onClick={() => setReviewCursor((cursor) => Math.max(0, cursor - 1))}><span aria-hidden="true">‹</span> Previous</button>
      <button className="secondary-button" aria-label="Next action" disabled={reviewCursor >= handCount} onClick={() => setReviewCursor((cursor) => Math.min(handCount, cursor + 1))}>Next <span aria-hidden="true">›</span></button>
      {original ? <button className="secondary-button" type="button" onClick={backToResult}>{selectedHand ? "Back to the review" : "Back to your result"}</button>
        : <button className="secondary-button" type="button" onClick={exitReview}>Exit review</button>}
    </div> : null}

    {inRubber && handLive ? <GameProgress summary={rubberSummary} /> : null}
    {!isReviewing && liveTurn ? <div className="hint-controls">
      {hintsOn && phase === "auction" && auctionHandSeat ? <strong className="hand-points" aria-label={`${highCardPoints(shownGame.hands[auctionHandSeat])} high-card points`}>{highCardPoints(shownGame.hands[auctionHandSeat])} HCP</strong> : null}
      {visibleBidHint && phase === "auction" ? <p role="status"><strong>Suggested: {compactCallLabel(visibleBidHint.bid)}</strong> {visibleBidHint.reason}</p> : null}
      {visibleHint && phase === "play" ? <p role="status">{visibleHint.reason}</p> : null}
      {hintThinking ? <p role="status">Thinking…</p> : null}
      <button className="secondary-button hint-toggle" type="button" role="switch" aria-checked={hintsOn} title={hintsOn ? "Hide hints" : "Show hints: your points and suggested bids and cards"} onClick={toggleHints}>Hints<span className="hint-switch" aria-hidden="true" /></button>
    </div> : null}

    {asking ? <Agreements selected={askingAt?.play} defenders={defenders} onClose={() => setAskingAt(undefined)} /> : null}
    {pickingClaim && game ? <ClaimPanel mode="pick" remaining={remainingTricks(game)} onClaim={claim} onCancel={() => setClaimPickedAt(undefined)} />
      : soloClaimPending && soloClaim ? <ClaimPanel mode="pending" text={`${pendingClaimText(soloClaim, remainingTricks(soloClaim.game), true)}. Checking…`} onWithdraw={() => setSoloClaim(undefined)} />
      : null}

    {botsFinishing && handLive ? <DraggableBanner className="online-resume" storageKey={autoPlayBannerKey} label="Auto play is on">
      <span>Auto play: a bot plays for you until this hand ends.</span>
      <button className="primary-button" type="button" onClick={() => setBotsFinishHandId(undefined)}>Stop auto play</button>
    </DraggableBanner> : null}

    {!isReviewing && currentRecord?.replay ? <p className="replay-notice" role="status">{replayNotice(currentRecord.replay.firstPlayedAt, true)}</p> : null}
    {message ? <p className="error-message" role="alert">{message}</p> : null}
  </>;

  return (
    <main className={`app-shell ${fullscreen ? "is-fullscreen" : ""}`}>
      {benchmarkPractice ? <p className="benchmark-practice-banner">Practice board {benchmarkPractice.record.board} as {benchmarkPractice.benchmark.profileId} · benchmark {benchmarkPractice.benchmark.sideScore} {benchmarkPractice.benchmark.side}</p> : null}
      <div className={`game-layout ${phase === "auction" || phase === "contract-choice" ? "auction-layout" : phase === "play" ? "play-layout" : "play-layout result-layout"}`}>
        <TableView
          game={withVisibleHands(shownGame, { bottomSeat, actingSeat: canAct ? actor : undefined, showBottomHand, showMiniBridgeDummy })}
          bottomSeat={bottomSeat}
          botSeats={playAgainstBots ? seats.filter((seat) => seat !== userSeat) : undefined}
          handLayout={handLayout}
          biddingHistoryOrder={biddingHistoryOrder}
          seatLabel={(seat) => {
            const character = playAgainstBots ? castCharacterAt(cast, seat, userSeat, ownCharacters) : undefined;
            return <>
              {character ? <span className="online-seat-label bot-name-tag" title={`${character.name}: ${character.blurb}`}><span className="online-seat-name">{character.name}</span></span> : null}
              {hintsOn && seat === userSeat ? <span className="solo-hints-indicator" aria-label="Hints active" title="Hints active">HINTS</span> : null}
            </>;
          }}
          actingSeat={canAct ? actor : undefined}
          displayedTrick={displayedTrick}
          agreementCards={game && defenders.length && !pickingClaim ? { defenders, select: play => setAskingAt({ game, play }) } : undefined}
          showCalls={showCalls}
          onToggleCalls={setAuctionShown}
          lastTrickOpen={lastTrickOpen}
          onToggleLastTrick={setLastTrickOpen}
          // Once the last trick has cleared, the whole deal is laid face-up around the result.
          revealedHands={displayedTrick.length ? undefined : shownGame.initialDeal}
          dealing={dealing && !isReviewing}
          cardsDisabled={!!temporaryTrick || pickingClaim || soloClaimPending}
          queueSeats={canAct ? [] : queueOwnerSeats}
          queuedCard={activeQueued}
          onCancelQueue={() => setQueued(undefined)}
          onQueue={(seat, card) => setQueued((current) => current?.seat === seat && cardId(current.card) === cardId(card) ? undefined : { handKey: currentHandId, seat, card })}
          statusText={statusText}
          boardLabel={!isReviewing && boardSet ? boardLabel(boardSet) : inRubber ? rubberHandLabel(rubber) : undefined}
          ariaLabel={isReviewing ? "Hand review" : "Bridge table"}
          mode={soloMode({ reviewing: isReviewing, benchmarkPractice: !!benchmarkPractice, dealtAgain, againstBots: playAgainstBots })}
          onBid={(bid) => { if (game) submitAction({ type: "bid", seat: game.currentActor, bid }); }}
          onChooseContract={(contractChoice) => { if (game) submitAction({ type: "chooseContract", seat: game.currentActor, ...contractChoice }); }}
          showMiniBridgeDummy={showMiniBridgeDummy}
          onPlay={(seat, card) => submitAction({ type: "play", seat, card })}
          hintedBid={visibleBidHint?.bid}
          hintedCards={visibleHint?.cardIds}
          confirmCalls={confirmCallsOn ? {
            meaning: (bid) => explainBid([...shownGame.auction, { seat: shownGame.currentActor, bid }], shownGame.auction.length, biddingStyle, "expert", biddingSkill(partnerOf(shownGame.currentActor)), keyCardPair(shownGame.currentActor))
          } : undefined}
          explainCall={{
            shown: shownExplanation,
            onToggle: (index) => setExplainedCall(shownExplanation === index ? undefined : { key: callsKey, index }),
            text: (index) => {
              const seat = shownGame.auction[index]!.seat;
              return explainBid(shownGame.auction, index, biddingStyle, biddingSkill(seat), biddingSkill(partnerOf(seat)), keyCardPair(seat));
            }
          }}
          tools={tableTools}
          overlay={tableOverlay}
        />
      </div>
      {menuDialog}
    </main>
  );
}
