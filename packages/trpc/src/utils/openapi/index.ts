import { STATUS_CODES } from "node:http";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { TRPC_ERROR_CODES_BY_KEY } from "@trpc/server/rpc";
import { generateOpenApiDocument, type OpenAPIObject } from "trpc-to-openapi";
import { appRouter } from "../../routers/index.js";
import { REST_ERROR_REASONS } from "../restErrorReason/index.js";

type PathsObject = NonNullable<OpenAPIObject["paths"]>;
type SchemaOrReference = NonNullable<NonNullable<OpenAPIObject["components"]>["schemas"]>[string];
type SchemaObject = Exclude<SchemaOrReference, { $ref: string }>;

/** Options for `generateOpenApiDocument`. Shared by the generator script, the dev server's live document, and tests. */
export const OPENAPI_DOCUMENT_OPTIONS = {
  title: "KubeRocketCI Portal API",
  description:
    "Contract rule: a client ignores unknown response fields and accepts an unknown enum value in a response.",
  version: "1.0.0",
  baseUrl: "/rest",
  securitySchemes: {
    bearerAuth: {
      type: "http",
      scheme: "bearer",
      bearerFormat: "JWT",
      description: "OIDC idToken",
    },
  },
} satisfies Parameters<typeof generateOpenApiDocument>[1];

const ERROR_SCHEMA_PREFIX = "error.";

/**
 * Fallback `error.message` when an HTTP status has no canonical phrase.
 * Shared with `restErrorResponse` (apps/server/src/config/rest-errors.ts).
 */
export const UNKNOWN_ERROR_PHRASE = "Unknown error";

/** Envelope `message` for a status. Node has no phrase for 499. */
export function httpStatusPhrase(status: number): string {
  if (status === 499) return "Client Closed Request";
  return STATUS_CODES[status] ?? UNKNOWN_ERROR_PHRASE;
}

const ENVELOPE_DESCRIPTION =
  "REST error envelope emitted by sendRestError. `reason` (when present) is a public machine-readable tag " +
  "from a fixed set that consumers should key off rather than parsing the human message. " +
  "`message` is the fixed public text of the tag with names as parameters; with no tag, the HTTP status phrase " +
  "(per status and integration for 503 not configured).";

const REASON_PROPERTY_SCHEMA = {
  type: "string",
  description:
    "Public machine-readable tag from the fixed set in `x-krci-reasons` (omitted when none applies). " +
    "Unlisted values are never sent.",
  "x-krci-reasons": [...REST_ERROR_REASONS],
} as const;

/**
 * Rewrites every `error.<CODE>` schema in an OpenAPI document so it describes
 * the REST envelope that `sendRestError` (apps/server/src/config/rest-errors.ts)
 * actually emits:
 *
 *   { error: { code, reason?, message } }
 *
 * trpc-to-openapi's default output documents tRPC's native error JSON
 * ({code, message, issues[]}), which is NOT what the Fastify adapter sends on
 * the wire. Calling this rewriter brings the doc in line with what REST
 * consumers (e.g. the Go CLI) actually receive, so generated client types are
 * accurate and key off `error.reason` rather than hand-parsing.
 *
 * Schema names (`error.BAD_REQUEST`, `error.NOT_FOUND`, ...) are preserved so
 * existing path `$ref` entries in the generated doc remain valid; only the
 * schema bodies change.
 */
export function rewriteErrorEnvelopeSchemas(doc: OpenAPIObject): void {
  const schemas = doc.components?.schemas;
  if (!schemas) return;

  for (const name of Object.keys(schemas)) {
    if (!name.startsWith(ERROR_SCHEMA_PREFIX)) continue;
    schemas[name] = errorEnvelopeSchema(name.slice(ERROR_SCHEMA_PREFIX.length));
  }
}

function errorEnvelopeSchema(trpcCode: string): SchemaObject {
  // Status and phrase as restErrorResponse (apps/server/src/config/rest-errors.ts) sends them.
  // An unknown code maps to 500 at runtime.
  const httpStatus = getHTTPStatusCodeFromError(new TRPCError({ code: trpcCode as TRPCError["code"] }));
  const phrase = httpStatusPhrase(httpStatus);

  return {
    type: "object",
    title: `${trpcCode} error envelope (${httpStatus})`,
    description: ENVELOPE_DESCRIPTION,
    required: ["error"],
    properties: {
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: {
            type: "string",
            description: "tRPC error code (string literal)",
            example: trpcCode,
          },
          reason: REASON_PROPERTY_SCHEMA,
          message: {
            type: "string",
            description:
              "Fixed text of `reason` with names as parameters; with no `reason`, the HTTP status phrase " +
              "(per status and integration for 503 not configured)",
            example: phrase,
          },
        },
      },
    },
    example: {
      error: { code: trpcCode, message: phrase },
    },
  };
}

export interface OpenApiFragment {
  paths: PathsObject;
  components: { schemas: Record<string, SchemaObject> };
}

export const ROUTES_WITHOUT_PROCEDURE_FILE = "openapi.routes-without-procedure.json";

export function buildOpenApiDocument(fragment: OpenApiFragment): OpenAPIObject {
  const doc = generateOpenApiDocument(appRouter, OPENAPI_DOCUMENT_OPTIONS);
  rewriteErrorEnvelopeSchemas(doc);

  const schemas: Record<string, SchemaOrReference> = { ...doc.components?.schemas };
  // sendRestError keeps any tRPC code (apps/server/src/config/rest-errors.ts).
  for (const code of Object.keys(TRPC_ERROR_CODES_BY_KEY)) {
    schemas[`${ERROR_SCHEMA_PREFIX}${code}`] ??= errorEnvelopeSchema(code);
  }

  const paths: PathsObject = { ...doc.paths };
  for (const [path, item] of Object.entries(fragment.paths)) {
    if (path in paths) throw new Error(`OpenAPI fragment path ${path} is also a procedure path`);
    paths[path] = item;
  }
  for (const [name, schema] of Object.entries(fragment.components.schemas)) {
    if (name in schemas) throw new Error(`OpenAPI fragment schema ${name} is also a generated schema`);
    schemas[name] = schema;
  }

  const result: OpenAPIObject = {
    ...doc,
    paths: sortByKey(paths),
    components: { ...doc.components, schemas: sortByKey(schemas) },
  };

  const unresolved = unresolvedSchemaRefs(result);
  if (unresolved.length > 0) {
    throw new Error(`OpenAPI document has unresolved $ref: ${unresolved.join(", ")}`);
  }
  return result;
}

const SCHEMA_REF_PREFIX = "#/components/schemas/";

function unresolvedSchemaRefs(doc: OpenAPIObject): string[] {
  const schemas = doc.components?.schemas ?? {};
  const unresolved = new Set<string>();

  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") {
        if (!value.startsWith(SCHEMA_REF_PREFIX) || !(value.slice(SCHEMA_REF_PREFIX.length) in schemas)) {
          unresolved.add(value);
        }
      } else {
        visit(value);
      }
    }
  };
  visit(doc);

  return [...unresolved].sort(compareCodeUnits);
}

function sortByKey<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => compareCodeUnits(a, b)));
}

/** Not `localeCompare`: the generated document must be byte-equal on each host locale. */
function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
