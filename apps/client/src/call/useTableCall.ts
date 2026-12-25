import { useState, useSyncExternalStore } from "react";
import type { StorageLike } from "@contractplay/persistence";
import type { CallClientMessage } from "@contractplay/protocol";
import { TableCall, type CallView, type VoiceCall } from "./tableCall.js";

/** The table's voice call, kept for as long as the table is open. The table's connection feeds it and ends it. `given` replaces it in the UI previews. */
export function useTableCall(send: (message: CallClientMessage) => void, storage: StorageLike, given?: VoiceCall): { call: VoiceCall; callView: CallView } {
  const [call] = useState<VoiceCall>(() => given ?? new TableCall(send, storage));
  return { call, callView: useSyncExternalStore(call.subscribe, call.view) };
}
