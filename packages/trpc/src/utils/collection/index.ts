import { compareNames, K8S_RESOURCE_NAME_MAX_LENGTH } from "@my-project/shared";
import { z } from "zod";
import { listCursorCodec } from "../listCursor/index.js";

const COLLECTION_DEFAULT_LIMIT = 50;
const COLLECTION_MAX_LIMIT = 100;

export function limitInputSchema(defaultLimit: number, maxLimit: number) {
  return z
    .number()
    .int()
    .min(1)
    .max(maxLimit)
    .default(defaultLimit)
    .describe(`The maximum number of items. Default ${defaultLimit}.`);
}

export const cursorInputSchema = z
  .string()
  .min(1)
  .max(8192)
  .describe("The `nextCursor` of the last answer, with the same filters.")
  .optional();

export const nextCursorSchema = z.string().nullable().describe("Null at the end of the list.");

export const collectionInputShape = {
  limit: limitInputSchema(COLLECTION_DEFAULT_LIMIT, COLLECTION_MAX_LIMIT),
  cursor: cursorInputSchema,
};

export function collectionSchema<Item extends z.ZodTypeAny>(item: Item) {
  return z.object({ items: z.array(item), nextCursor: nextCursorSchema });
}

export type SortKey = readonly (string | number)[];

export interface CollectionOrder<Row, Key extends SortKey = readonly []> {
  /** Part of the cursor scope: a cursor of one collection is not valid in another. */
  collection: string;
  /** Before the resource name in the order. No sort key: the order is the resource name. */
  sortKey?: { schema: z.ZodType<Key>; of: (row: Row) => Key };
}

interface Named {
  metadata: { name: string };
}

type Place = { k: SortKey; n: string };

function compareKeys(a: SortKey, b: SortKey): number {
  for (let part = 0; part < a.length; part++) {
    const [left, right] = [a[part], b[part]];
    const order =
      typeof left === "number" && typeof right === "number" ? left - right : compareNames(String(left), String(right));
    if (order !== 0) return order;
  }
  return 0;
}

/**
 * The resource name ends the order: it is unique in a namespace, so no two rows have one place.
 * The cursor is the place of the last row, not an offset: rows can come or go between two calls.
 * `scope`: each value that selects the rows (namespace, parent, filters).
 * Call it before the Kubernetes read: it throws `invalid_input` for a cursor of another list.
 */
export function collectionPager<Row extends Named, Key extends SortKey>(
  { collection, sortKey }: CollectionOrder<Row, Key>,
  { limit, cursor }: { limit: number; cursor?: string },
  scope: Record<string, unknown>
): { pageOf: (rows: readonly Row[]) => { rows: Row[]; nextCursor: string | null } } {
  const cursorScope = { ...scope, collection };
  const keySchema: z.ZodType<SortKey> = sortKey?.schema ?? z.tuple([]);
  const codec = listCursorCodec<Place>(
    z.object({ k: keySchema, n: z.string().max(K8S_RESOURCE_NAME_MAX_LENGTH) }).strict()
  );
  const after = cursor === undefined ? undefined : codec.decode(cursor, cursorScope);
  const placeOf = (row: Row): Place => ({ k: sortKey?.of(row) ?? [], n: row.metadata.name });
  const compare = (a: Place, b: Place) => compareKeys(a.k, b.k) || compareNames(a.n, b.n);

  return {
    pageOf: (rows) => {
      const placed = rows.map((row) => ({ row, place: placeOf(row) }));
      const rest = (after === undefined ? placed : placed.filter(({ place }) => compare(place, after) > 0)).sort(
        (a, b) => compare(a.place, b.place)
      );
      const page = rest.slice(0, limit);
      const last = page.at(-1);
      return {
        rows: page.map(({ row }) => row),
        nextCursor: last && rest.length > limit ? codec.encode(last.place, cursorScope) : null,
      };
    },
  };
}
