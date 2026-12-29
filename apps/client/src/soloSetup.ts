import { isRubberLimit } from "@contractplay/core";
import { AGGRESSIONS, type Aggression, type BotEngine, type BotTraits, type GameMode, type Seat, type SkillLevel } from "@contractplay/core";
import { BOT_CHARACTERS, type BotCharacter } from "@contractplay/bots";
import { isOwnCharacterId, type OwnCharacter } from "@contractplay/persistence";
import { rosterCharacter } from "./ownCharacters.js";

export type SoloOpponents = "bots" | "manual";
export type SoloScoring = "rubber" | "single";
/** A cast member's or own character's id, or "custom" for a bot that takes the setup's own skill and aggressiveness. */
export type CastChoice = string;
/** Who sits where around the player: partner, left-hand opponent (next to call) and right-hand opponent. */
export type BotCast = Readonly<{ partner: CastChoice; left: CastChoice; right: CastChoice }>;
export const CAST_ROLES = ["partner", "left", "right"] as const;
export type CastRole = typeof CAST_ROLES[number];
export type CustomEngine = "built-in" | "ben";
/** How the next solo hand is set up; the lobby's Play panel writes it and solo reads it. */
export type SoloSetup = Readonly<{ opponents: SoloOpponents; seat: Seat; botSkill: SkillLevel; biddingStyle: "SAYC" | "2/1"; gameMode: GameMode; botAggression: Aggression; cast: BotCast; scoring: SoloScoring; maxHands?: number | undefined;
  /** How bots at Expert skill choose their cards: by rules, or by simulating likely layouts (`sim`). */
  botEngine: BotEngine;
  /** Who plays the custom bots' seats: the bots built in, or the BEN engine over the internet (see `benBots.tsx`). */
  customEngine: CustomEngine }>;

export const customCast: BotCast = { partner: "custom", left: "custom", right: "custom" };
export const defaultSoloSetup: SoloSetup = { opponents: "bots", seat: "north", botSkill: "beginner", biddingStyle: "SAYC", gameMode: "auction", botAggression: "normal", cast: customCast, scoring: "rubber", botEngine: "sim", customEngine: "built-in" };

const setupKey = "contractplay.soloSetup";
/** Scoring keeps the key it had before the rest of the setup was remembered. */
const scoringKey = "contractplay.scoring";
const seats: readonly Seat[] = ["north", "east", "south", "west"];
const skills: readonly SkillLevel[] = ["beginner", "intermediate", "advanced", "expert"];

function read(storage: Pick<Storage, "getItem">, key: string): string | null {
  try { return storage.getItem(key); } catch { return null; }
}

const castChoices: readonly CastChoice[] = ["custom", ...BOT_CHARACTERS.map((character) => character.id)];

/** An own character is kept by id even if this device doesn't hold it (yet): until it does, that seat plays as the custom bot. */
const readChoice = (value: unknown): CastChoice => isOwnCharacterId(value) ? value : pick(value, castChoices, "custom");

function readCast(value: unknown): BotCast {
  const stored = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return { partner: readChoice(stored.partner), left: readChoice(stored.left), right: readChoice(stored.right) };
}

/** Where each cast role sits for a player in this seat. */
export function castRoleOf(seat: Seat, userSeat: Seat): CastRole | undefined {
  const turn = (seats.indexOf(seat) - seats.indexOf(userSeat) + 4) % 4;
  return turn === 1 ? "left" : turn === 2 ? "partner" : turn === 3 ? "right" : undefined;
}

/** The character sitting in this seat, a cast member or one of the player's own, rather than a custom bot (or the player). */
export function castCharacterAt(cast: BotCast, seat: Seat, userSeat: Seat, own: readonly OwnCharacter[]): BotCharacter | undefined {
  const role = castRoleOf(seat, userSeat);
  return role ? rosterCharacter(cast[role], own) : undefined;
}

/** How the bot in this seat plays: its character's skill, aggressiveness and dials, or the setup's own for a custom bot. */
export function botSettingsAt(setup: Pick<SoloSetup, "cast" | "botSkill" | "botAggression"> & { botEngine?: BotEngine }, seat: Seat, userSeat: Seat,
  own: readonly OwnCharacter[]): { skill: SkillLevel; aggression: Aggression; traits?: Partial<BotTraits>; engine: BotEngine } {
  const character = castCharacterAt(setup.cast, seat, userSeat, own);
  const skill = character?.skill ?? setup.botSkill;
  // Simulated card play is Expert's: a weaker bot keeps its rules, so it still plays like itself.
  const engine: BotEngine = setup.botEngine === "sim" && skill === "expert" ? "sim" : "rules";
  if (!character) return { skill, aggression: setup.botAggression, engine };
  return { skill, aggression: character.aggression, ...(character.traits ? { traits: character.traits } : {}), engine };
}

/** Whether any seat is a custom bot (or a character this device doesn't hold), so the setup's own skill and aggressiveness still matter. */
export const castHasCustom = (cast: BotCast, own: readonly OwnCharacter[]): boolean => CAST_ROLES.some((role) => !rosterCharacter(cast[role], own));

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback;
}

/** Reads the stored setup; any missing or unreadable field takes its default. */
export function loadSoloSetup(storage: Pick<Storage, "getItem">): SoloSetup {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(read(storage, setupKey) ?? "{}");
    if (parsed && typeof parsed === "object") stored = parsed as Record<string, unknown>;
  } catch { /* unreadable: defaults */ }
  return {
    opponents: pick<SoloOpponents>(stored.opponents, ["bots", "manual"], defaultSoloSetup.opponents),
    seat: pick(stored.seat, seats, defaultSoloSetup.seat),
    botSkill: pick(stored.botSkill, skills, defaultSoloSetup.botSkill),
    biddingStyle: pick<"SAYC" | "2/1">(stored.biddingStyle, ["SAYC", "2/1"], defaultSoloSetup.biddingStyle),
    gameMode: pick<GameMode>(stored.gameMode, ["auction", "minibridge"], defaultSoloSetup.gameMode),
    botAggression: pick(stored.botAggression, AGGRESSIONS, defaultSoloSetup.botAggression),
    ...(isRubberLimit(stored.maxHands) ? { maxHands: stored.maxHands } : {}),
    cast: readCast(stored.cast),
    scoring: read(storage, scoringKey) === "single" ? "single" : "rubber",
    // Stored as `expertPlay`: setups saved in 0.1.52 carry `botEngine: "rules"` from when Rules was the default, and
    // ignoring that field lets them start on Simulation, the default since 0.1.53.
    botEngine: pick<BotEngine>(stored.expertPlay, ["rules", "sim"], defaultSoloSetup.botEngine),
    customEngine: pick<CustomEngine>(stored.customEngine, ["built-in", "ben"], defaultSoloSetup.customEngine)
  };
}

/** Whether any setup has been remembered yet (it has not for hands started before setups were remembered). */
export function soloSetupStored(storage: Pick<Storage, "getItem">): boolean {
  return read(storage, setupKey) !== null;
}

export function saveSoloSetup(storage: Pick<Storage, "setItem">, setup: SoloSetup): void {
  const { scoring, botEngine, ...rest } = setup;
  try {
    storage.setItem(setupKey, JSON.stringify({ ...rest, expertPlay: botEngine }));
    storage.setItem(scoringKey, scoring);
  } catch { /* the choice just won't be remembered */ }
}
