import { z } from "@my-project/shared";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";
import { listCursorCodec } from "../../utils/listCursor/index.js";
import type { RunHistoryPlace } from "./runHistory.js";

export interface ListPosition {
  /** Sort key of the last item, in ms. */
  key: number;
  /** The last live run at `key`: live runs with one key are in name order. `null` after a run history run at `key`. */
  lastLive: string | null;
  /** The last run history row that a page gave or passed over; `null` before the first one. */
  lastHistory: RunHistoryPlace | null;
}

/** The run history bound is the last µs of the key: a safe integer. */
const MAX_KEY_MS = Math.floor((Number.MAX_SAFE_INTEGER - 999) / 1000);

const runName = z.string().max(253);

const cursorCodec = listCursorCodec(
  z
    .object({
      k: z.number().int().min(0).max(MAX_KEY_MS),
      l: runName.nullable(),
      h: z
        .object({ t: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), u: tektonInputSchemas.uuid })
        .strict()
        .nullable(),
    })
    .strict()
);

export function encodeCursor(position: ListPosition, scope: Record<string, unknown>): string {
  return cursorCodec.encode(
    {
      k: position.key,
      l: position.lastLive,
      h: position.lastHistory && { t: position.lastHistory.timeUs, u: position.lastHistory.uid },
    },
    scope
  );
}

/** `scope`: the same value as for `encodeCursor`. */
export function decodeCursor(cursor: string, scope: Record<string, unknown>): ListPosition {
  const { k, l, h } = cursorCodec.decode(cursor, scope);
  return { key: k, lastLive: l, lastHistory: h && { timeUs: h.t, uid: h.u } };
}
