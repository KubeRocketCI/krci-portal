import { createHash } from "node:crypto";
import { compareNames } from "@my-project/shared";
import type { z } from "zod";
import { invalidInputError } from "../restErrorReason/index.js";

const CURSOR_VERSION = 1;

/** The hash binds a cursor to the scope of its list, in any key order. */
function scopeHashOf(scope: Record<string, unknown>): string {
  const canonical = Object.entries(scope)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => compareNames(a, b));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("base64url").slice(0, 22);
}

export interface ListCursorCodec<Position> {
  encode: (position: Position, scope: Record<string, unknown>) => string;
  /** `scope`: the same value as for `encode`. */
  decode: (cursor: string, scope: Record<string, unknown>) => Position;
}

/** `positionSchema` must be strict: it refuses the cursor of a list with another position form. */
export function listCursorCodec<Position extends Record<string, unknown>>(
  positionSchema: z.ZodType<Position>
): ListCursorCodec<Position> {
  return {
    encode: (position, scope) =>
      Buffer.from(JSON.stringify({ v: CURSOR_VERSION, q: scopeHashOf(scope), ...position })).toString("base64url"),
    decode: (cursor, scope) => {
      let decoded: unknown;
      try {
        decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      } catch {
        throw invalidCursor();
      }
      if (typeof decoded !== "object" || decoded === null || Array.isArray(decoded)) throw invalidCursor();
      const { v, q, ...position } = decoded as Record<string, unknown>;
      const parsed = positionSchema.safeParse(position);
      if (v !== CURSOR_VERSION || q !== scopeHashOf(scope) || !parsed.success) throw invalidCursor();
      return parsed.data;
    },
  };
}

function invalidCursor() {
  return invalidInputError(
    "cursor",
    "is not the nextCursor of a list with the same filters",
    "cursor is not a nextCursor of this list"
  );
}
