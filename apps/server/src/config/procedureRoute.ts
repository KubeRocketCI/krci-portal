import { OPENAPI_DOCUMENT_OPTIONS, type PortalMeta } from "@my-project/trpc";
import type { AnyProcedure, AnyRouter } from "@trpc/server";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { sendRestError } from "./rest-errors.js";

export type ProcedurePath<TRecord, TPrefix extends string = ""> = {
  [K in keyof TRecord & string]: TRecord[K] extends AnyProcedure
    ? `${TPrefix}${K}`
    : ProcedurePath<TRecord[K], `${TPrefix}${K}.`>;
}[keyof TRecord & string];

export interface ProcedureRouteOptions<TRouter extends AnyRouter> {
  router: TRouter;
  path: ProcedurePath<TRouter["_def"]["record"]>;
  buildCaller: (req: FastifyRequest, res: FastifyReply) => Promise<object>;
}

type QueryValue = string | string[] | undefined;

const BODY_METHODS: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH"]);
const NUMBER_PATTERN = /^-?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;

/**
 * Input: path parameters over the JSON body (POST, PUT, PATCH) or over the query.
 * A body that is not a JSON object goes to the input schema as it is: 400.
 * A JSON body needs a CORS preflight; a text body or no body does not.
 * A query or path value becomes a number or boolean when its schema field is one.
 * An empty query value is dropped. A `z.void()` input, or an optional object
 * input with no query or path value, gets no input.
 * Success status: `meta.successStatus`, default 200.
 */
export function registerProcedureRoute<TRouter extends AnyRouter>(
  fastify: FastifyInstance,
  { router, path, buildCaller }: ProcedureRouteOptions<TRouter>
): void {
  const dotPath = String(path);
  const procedure = (
    router._def.procedures as Record<string, AnyProcedure | undefined>
  )[dotPath];
  const meta = procedure?._def.meta as PortalMeta | undefined;
  const openapi = meta?.openapi;
  if (!procedure || !openapi) {
    throw new Error(`Procedure ${dotPath} has no meta.openapi`);
  }
  const successStatus = meta?.successStatus;

  const shape = inputShape(procedure);

  fastify.route({
    method: openapi.method,
    url:
      OPENAPI_DOCUMENT_OPTIONS.baseUrl +
      openapi.path.replace(/\{(\w+)\}/g, ":$1"),
    handler: async (req, res) => {
      try {
        const caller = await buildCaller(req, res);
        const call = dotPath
          .split(".")
          .reduce<unknown>(
            (node, key) => (node as Record<string, unknown>)[key],
            caller
          ) as (input: unknown) => Promise<unknown>;
        const result = await call(procedureInput(req, openapi.method, shape));
        if (successStatus !== undefined) res.code(successStatus);
        return result;
      } catch (error) {
        return sendRestError(error, req, res);
      }
    },
  });
}

/** `undefined`: the procedure has no input. `fields` has no prototype. */
type InputShape =
  { fields: Record<string, ZodLike>; optional: boolean } | undefined;

/** Matched by `_zod.def.type`: a procedure schema can come from another zod copy, so `instanceof` fails. */
interface ZodLike {
  _zod: {
    def: {
      type: string;
      innerType?: ZodLike;
      in?: ZodLike;
      getter?: () => ZodLike;
      element?: ZodLike;
    };
  };
  shape?: Record<string, ZodLike>;
}

const VOID_TYPES = new Set(["void", "undefined", "never"]);

function defOf(schema: ZodLike): ZodLike["_zod"]["def"] {
  return schema._zod.def;
}

function inputShape(procedure: AnyProcedure): InputShape {
  const inputs = procedure._def.inputs as unknown as ZodLike[];
  const objects = inputs.map(unwrap);
  if (
    objects.length === 0 ||
    objects.every((s) => VOID_TYPES.has(defOf(s).type))
  ) {
    return undefined;
  }
  const fields: Record<string, ZodLike> = Object.assign(
    Object.create(null),
    ...objects.filter((s) => defOf(s).type === "object").map((s) => s.shape)
  );
  return {
    fields,
    optional: inputs.every((s) => defOf(s).type === "optional"),
  };
}

/** A `preprocess` is a pipe from a transform: it stops here and gets no conversion. */
function unwrap(schema: ZodLike): ZodLike {
  const def = defOf(schema);
  switch (def.type) {
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "nonoptional":
    case "catch":
    case "readonly":
      return def.innerType ? unwrap(def.innerType) : schema;
    case "pipe":
      return def.in ? unwrap(def.in) : schema;
    case "lazy":
      return def.getter ? unwrap(def.getter()) : schema;
    default:
      return schema;
  }
}

function procedureInput(
  req: FastifyRequest,
  method: string,
  shape: InputShape
): unknown {
  if (shape === undefined) return undefined;

  const params = convertValues(
    (req.params ?? {}) as Record<string, QueryValue>,
    shape.fields
  );

  if (BODY_METHODS.has(method)) {
    if (Object.keys(params).length === 0 || !isPlainObject(req.body)) {
      return req.body;
    }
    return { ...req.body, ...params };
  }

  const input = {
    ...convertValues(
      (req.query ?? {}) as Record<string, QueryValue>,
      shape.fields
    ),
    ...params,
  };
  return shape.optional && Object.keys(input).length === 0 ? undefined : input;
}

/** `Object.fromEntries` makes `__proto__` an own key, not the prototype. */
function convertValues(
  values: Record<string, QueryValue>,
  fields: Record<string, ZodLike>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([key, raw]) => [key, convertValue(raw, fields[key])] as const)
      .filter(([, value]) => value !== undefined)
  );
}

function convertValue(raw: QueryValue, schema: ZodLike | undefined): unknown {
  const values = (Array.isArray(raw) ? raw : [raw]).filter(
    (value): value is string => value !== undefined && value !== ""
  );
  if (values.length === 0) return undefined;

  const field = schema ? unwrap(schema) : undefined;
  const { type, element } = field ? defOf(field) : {};
  if (type === "array" && element) {
    const itemField = unwrap(element);
    return values.map((value) => convertScalar(value, itemField));
  }
  // Zod rejects an array for a single field: 400.
  if (values.length > 1) return values;
  return convertScalar(values[0], field);
}

function convertScalar(value: string, field: ZodLike | undefined): unknown {
  switch (field ? defOf(field).type : undefined) {
    case "number":
      return NUMBER_PATTERN.test(value) ? Number(value) : value;
    case "boolean":
      if (value === "true") return true;
      if (value === "false") return false;
      return value;
    default:
      return value;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
