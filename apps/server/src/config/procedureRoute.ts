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

/** Matched by `_def.typeName`: a procedure schema can come from another zod copy, so `instanceof` fails. */
interface ZodLike {
  _def: {
    typeName?: string;
    innerType?: ZodLike;
    schema?: ZodLike;
    type?: ZodLike;
    in?: ZodLike;
    getter?: () => ZodLike;
    effect?: { type: string };
  };
  shape?: Record<string, ZodLike> | (() => Record<string, ZodLike>);
}

const VOID_TYPES = new Set(["ZodVoid", "ZodUndefined", "ZodNever"]);

function inputShape(procedure: AnyProcedure): InputShape {
  const inputs = procedure._def.inputs as unknown as ZodLike[];
  const objects = inputs.map(unwrap);
  if (
    objects.length === 0 ||
    objects.every((s) => VOID_TYPES.has(s._def.typeName ?? ""))
  ) {
    return undefined;
  }
  const fields: Record<string, ZodLike> = Object.assign(
    Object.create(null),
    ...objects
      .filter((s) => s._def.typeName === "ZodObject")
      .map((s) => (typeof s.shape === "function" ? s.shape() : s.shape))
  );
  return {
    fields,
    optional: inputs.every((s) => s._def.typeName === "ZodOptional"),
  };
}

function unwrap(schema: ZodLike): ZodLike {
  const def = schema._def;
  switch (def.typeName) {
    case "ZodOptional":
    case "ZodNullable":
    case "ZodDefault":
    case "ZodCatch":
    case "ZodReadonly":
      return def.innerType ? unwrap(def.innerType) : schema;
    case "ZodBranded":
      return def.type ? unwrap(def.type) : schema;
    case "ZodPipeline":
      return def.in ? unwrap(def.in) : schema;
    case "ZodLazy":
      return def.getter ? unwrap(def.getter()) : schema;
    case "ZodEffects":
      // A preprocess reads the raw string; no conversion under it.
      return def.effect?.type !== "preprocess" && def.schema
        ? unwrap(def.schema)
        : schema;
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
  if (field?._def.typeName === "ZodArray" && field._def.type) {
    const element = unwrap(field._def.type);
    return values.map((value) => convertScalar(value, element));
  }
  // Zod rejects an array for a single field: 400.
  if (values.length > 1) return values;
  return convertScalar(values[0], field);
}

function convertScalar(value: string, field: ZodLike | undefined): unknown {
  switch (field?._def.typeName) {
    case "ZodNumber":
      return NUMBER_PATTERN.test(value) ? Number(value) : value;
    case "ZodBoolean":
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
