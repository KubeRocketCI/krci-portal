import { createHash } from "node:crypto";
import { z } from "zod";
import { invalidInputError } from "../../utils/restErrorReason/index.js";
import type { RunHistoryPlace } from "./runHistory.js";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";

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

const cursorSchema = z
  .object({
    v: z.literal(1),
    q: z.string(),
    k: z.number().int().min(0).max(MAX_KEY_MS),
    l: runName.nullable(),
    h: z
      .object({ t: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), u: tektonInputSchemas.uuid })
      .strict()
      .nullable(),
  })
  .strict();

/** The hash binds a cursor to the namespace and the filters of its list, in any key order. */
function queryHashOf(scope: Record<string, unknown>): string {
  const canonical = Object.entries(scope)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("base64url").slice(0, 22);
}

export function encodeCursor(position: ListPosition, scope: Record<string, unknown>): string {
  const cursor: z.infer<typeof cursorSchema> = {
    v: 1,
    q: queryHashOf(scope),
    k: position.key,
    l: position.lastLive,
    h: position.lastHistory && { t: position.lastHistory.timeUs, u: position.lastHistory.uid },
  };
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** `scope`: the same value as for `encodeCursor`. */
export function decodeCursor(cursor: string, scope: Record<string, unknown>): ListPosition {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw invalidCursor();
  }
  const parsed = cursorSchema.safeParse(decoded);
  if (!parsed.success || parsed.data.q !== queryHashOf(scope)) throw invalidCursor();
  const { k, l, h } = parsed.data;
  return { key: k, lastLive: l, lastHistory: h && { timeUs: h.t, uid: h.u } };
}

function invalidCursor() {
  return invalidInputError(
    "cursor",
    "is not the nextCursor of a list with the same filters",
    "cursor is not a nextCursor of this list"
  );
}
