import { useState, useSyncExternalStore } from "react";
import type { StorageLike } from "@contractplay/persistence";
import type { CallClientMessage } from "@contractplay/protocol";
import { TableCall, type CallView } from "./tableCall.js";

/** The table's voice call, kept for as long as the table is open. The table's connection feeds it and ends it. */
export function useTableCall(send: (message: CallClientMessage) => void, storage: StorageLike): { call: TableCall; callView: CallView } {
  const [call] = useState(() => new TableCall(send, storage));
  return { call, callView: useSyncExternalStore(call.subscribe, call.view) };
}
