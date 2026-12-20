import { describe, it, expect } from "vitest";
import { initTRPC } from "@trpc/server";
import { generateOpenApiDocument, type OpenAPIObject } from "trpc-to-openapi";
import { BUILD_MANAGED_PARAM_NAMES, z } from "@my-project/shared";
import { appRouter } from "../../routers/index.js";
import type { PortalMeta } from "../../trpc.js";
import { REST_ERROR_REASONS } from "../restErrorReason/index.js";
import {
  applySuccessStatuses,
  buildOpenApiDocument,
  OPENAPI_DOCUMENT_OPTIONS,
  rewriteErrorEnvelopeSchemas,
} from "./index.js";

interface RewrittenSchema {
  type: string;
  required: string[];
  properties: {
    error: {
      type: string;
      required: string[];
      properties: {
        code: { example: string };
        reason: { description: string; "x-krci-reasons": string[] };
        message: { example: string };
      };
    };
  };
  example: { error: { code: string; message: string } };
}

type DocWithSchemas = OpenAPIObject & { components: { schemas: Record<string, unknown> } };

const makeDoc = (schemas: Record<string, unknown>): DocWithSchemas =>
  ({
    openapi: "3.1.0",
    info: { title: "test", version: "1.0.0" },
    components: { schemas },
  }) as DocWithSchemas;

const BUILD_PATH = "/v1/projects/{project}/branches/{branch}/builds";

describe("rewriteErrorEnvelopeSchemas", () => {
  it("rewrites every error.* schema to describe the {error: {code, reason?, message}} envelope", () => {
    const doc = makeDoc({
      "error.BAD_REQUEST": {
        type: "object",
        properties: {
          message: { type: "string" },
          code: { type: "string" },
          issues: { type: "array" },
        },
        required: ["message", "code"],
      },
      "error.NOT_FOUND": {
        type: "object",
        properties: { message: { type: "string" }, code: { type: "string" } },
        required: ["message", "code"],
      },
    });

    rewriteErrorEnvelopeSchemas(doc);

    const bad = doc.components.schemas["error.BAD_REQUEST"] as unknown as RewrittenSchema;

    expect(bad.type).toBe("object");
    expect(bad.required).toEqual(["error"]);
    expect(bad.properties.error.type).toBe("object");
    expect(bad.properties.error.required).toEqual(["code", "message"]);
    expect(bad.properties.error.properties.code.example).toBe("BAD_REQUEST");
    expect(bad.properties.error.properties.message.example).toBe("Bad Request");
    expect(typeof bad.properties.error.properties.reason.description).toBe("string");
    expect(bad.properties.error.properties.reason["x-krci-reasons"]).toEqual([...REST_ERROR_REASONS]);
    // The legacy top-level `issues` field is gone after the rewrite.
    expect((bad.properties as Record<string, unknown>).issues).toBeUndefined();
    expect(bad.example.error.code).toBe("BAD_REQUEST");
    expect(bad.example.error.message).toBe("Bad Request");
  });

  it("uses the correct HTTP status phrase for each tRPC code", () => {
    const doc = makeDoc({
      "error.UNAUTHORIZED": {},
      "error.FORBIDDEN": {},
      "error.NOT_FOUND": {},
      "error.TIMEOUT": {},
      "error.CONFLICT": {},
      "error.UNPROCESSABLE_CONTENT": {},
      "error.TOO_MANY_REQUESTS": {},
      "error.INTERNAL_SERVER_ERROR": {},
    });

    rewriteErrorEnvelopeSchemas(doc);

    const phrase = (key: string) => (doc.components.schemas[key] as unknown as RewrittenSchema).example.error.message;

    expect(phrase("error.UNAUTHORIZED")).toBe("Unauthorized");
    expect(phrase("error.FORBIDDEN")).toBe("Forbidden");
    expect(phrase("error.NOT_FOUND")).toBe("Not Found");
    expect(phrase("error.TIMEOUT")).toBe("Request Timeout");
    expect(phrase("error.CONFLICT")).toBe("Conflict");
    expect(phrase("error.UNPROCESSABLE_CONTENT")).toBe("Unprocessable Entity");
    expect(phrase("error.TOO_MANY_REQUESTS")).toBe("Too Many Requests");
    expect(phrase("error.INTERNAL_SERVER_ERROR")).toBe("Internal Server Error");
  });

  it("leaves non-error.* schemas untouched", () => {
    const original = {
      type: "object",
      properties: { kind: { type: "string", enum: ["created"] } },
    };
    const doc = makeDoc({
      PipelineRunStartCreatedResponse: original,
      "error.BAD_REQUEST": {},
    });

    rewriteErrorEnvelopeSchemas(doc);

    expect(doc.components.schemas.PipelineRunStartCreatedResponse).toBe(original);
  });

  it("is a no-op when components.schemas is missing", () => {
    const doc: OpenAPIObject = {
      openapi: "3.1.0",
      info: { title: "test", version: "1.0.0" },
    };
    expect(() => rewriteErrorEnvelopeSchemas(doc)).not.toThrow();
  });

  it("delegates to tRPC's runtime mapping for unknown codes (defaults to 500)", () => {
    // tRPC's getStatusCodeFromKey returns 500 for any code not in
    // TRPC_ERROR_CODES_BY_KEY — the same fallback a real client would see if
    // a procedure threw with a custom code. Asserting this keeps the schema
    // examples in lockstep with runtime behaviour.
    const doc = makeDoc({ "error.UNKNOWN_CUSTOM_CODE": {} });
    rewriteErrorEnvelopeSchemas(doc);
    const schema = doc.components.schemas["error.UNKNOWN_CUSTOM_CODE"] as unknown as RewrittenSchema;
    expect(schema.example.error.code).toBe("UNKNOWN_CUSTOM_CODE");
    expect(schema.example.error.message).toBe("Internal Server Error");
  });
});

describe("applySuccessStatuses", () => {
  const toy = initTRPC.meta<PortalMeta>().create();
  const toyRouter = toy.router({
    gadgets: toy.router({
      create: toy.procedure
        .meta({ openapi: { method: "POST", path: "/gadgets/{kind}" }, successStatus: 201 })
        .input(z.object({ kind: z.string(), name: z.string() }))
        .output(z.object({ name: z.string() }))
        .mutation(({ input }) => ({ name: input.name })),
      list: toy.procedure
        .meta({ openapi: { method: "GET", path: "/gadgets" } })
        .input(z.void())
        .output(z.array(z.string()))
        .query(() => []),
    }),
  });
  const generateToy = () => generateOpenApiDocument(toyRouter, { title: "toy", version: "1.0.0", baseUrl: "/rest" });

  it("moves the generated 200 response of the operation to its status and keeps its content", () => {
    const doc = generateToy();
    const original = doc.paths?.["/gadgets/{kind}"]?.post?.responses?.["200"];

    applySuccessStatuses(doc, toyRouter);

    const responses = doc.paths?.["/gadgets/{kind}"]?.post?.responses ?? {};
    expect(responses["200"]).toBeUndefined();
    expect(responses["201"]).toEqual(original);
  });

  it("leaves a procedure without successStatus on 200", () => {
    const doc = generateToy();

    applySuccessStatuses(doc, toyRouter);

    expect(Object.keys(doc.paths?.["/gadgets"]?.get?.responses ?? {})).toContain("200");
  });
});

describe("buildOpenApiDocument", () => {
  const schemaTitles = (doc: OpenAPIObject) =>
    Object.fromEntries(
      Object.entries(doc.components?.schemas ?? {}).map(([name, schema]) => [
        name,
        (schema as { title?: string }).title,
      ])
    );

  it("states the contract rule for clients", () => {
    expect(buildOpenApiDocument().info.description).toBe(
      "Contract rule: a client ignores unknown response fields and accepts an unknown enum value in a response."
    );
  });

  it("has an error envelope schema with its HTTP status for each code the REST layer sends", () => {
    const titles = schemaTitles(buildOpenApiDocument());

    expect(titles).toMatchObject({
      "error.BAD_REQUEST": "BAD_REQUEST error envelope (400)",
      "error.UNAUTHORIZED": "UNAUTHORIZED error envelope (401)",
      "error.FORBIDDEN": "FORBIDDEN error envelope (403)",
      "error.NOT_FOUND": "NOT_FOUND error envelope (404)",
      "error.TIMEOUT": "TIMEOUT error envelope (408)",
      "error.CONFLICT": "CONFLICT error envelope (409)",
      "error.UNPROCESSABLE_CONTENT": "UNPROCESSABLE_CONTENT error envelope (422)",
      "error.TOO_MANY_REQUESTS": "TOO_MANY_REQUESTS error envelope (429)",
      "error.CLIENT_CLOSED_REQUEST": "CLIENT_CLOSED_REQUEST error envelope (499)",
      "error.INTERNAL_SERVER_ERROR": "INTERNAL_SERVER_ERROR error envelope (500)",
      "error.BAD_GATEWAY": "BAD_GATEWAY error envelope (502)",
      "error.SERVICE_UNAVAILABLE": "SERVICE_UNAVAILABLE error envelope (503)",
      "error.GATEWAY_TIMEOUT": "GATEWAY_TIMEOUT error envelope (504)",
    });
  });

  it("shows the generated success response of a procedure with meta.successStatus under that status", () => {
    const doc = buildOpenApiDocument();
    const statuses = (method: "get" | "post") =>
      Object.keys(doc.paths?.["/v1/pipelineruns"]?.[method]?.responses ?? {});

    expect(statuses("post")).toEqual(["201", "400", "401", "403", "404", "500"]);
    expect(statuses("get")).toContain("200");
  });

  it("lists paths and schemas by name", () => {
    const doc = buildOpenApiDocument();
    const pathNames = Object.keys(doc.paths ?? {});
    const schemaNames = Object.keys(doc.components?.schemas ?? {});

    expect(pathNames).toEqual([...pathNames].sort());
    expect(schemaNames).toEqual([...schemaNames].sort());
  });
});

describe("generated document", () => {
  const generate = () => generateOpenApiDocument(appRouter, OPENAPI_DOCUMENT_OPTIONS);

  interface BuildOperation {
    security: Array<Record<string, string[]>>;
    requestBody: {
      content: Record<string, { schema: { properties: Record<string, Record<string, unknown>> } }>;
    };
  }

  const buildOperation = (doc: ReturnType<typeof generate>) =>
    doc.paths?.[BUILD_PATH]?.post as unknown as BuildOperation;

  it("exposes the build operation behind bearerAuth", () => {
    expect(buildOperation(generate()).security).toEqual([{ bearerAuth: [] }]);
  });

  it("declares the statuses each PipelineRun procedure raises itself", () => {
    const doc = generate();
    const statuses = (path: string, method: "post" | "patch" = "post") =>
      Object.keys(doc.paths?.[path]?.[method]?.responses ?? {});

    expect(Object.keys(buildOpenApiDocument().paths?.[BUILD_PATH]?.post?.responses ?? {})).toEqual([
      "201",
      "400",
      "401",
      "403",
      "404",
      "409",
      "500",
    ]);
    expect(Object.keys(buildOpenApiDocument().paths?.["/v1/pipelineruns"]?.post?.responses ?? {})).toEqual([
      "201",
      "400",
      "401",
      "403",
      "404",
      "500",
    ]);
    expect(statuses("/v1/pipelineruns/{name}", "patch")).toEqual(["200", "400", "401", "500"]);
  });

  it("declares the Dependency-Track statuses on the SCA list and summary routes", () => {
    const doc = generate();
    const statuses = (path: string) => Object.keys(doc.paths?.[path]?.get?.responses ?? {}).sort();
    const all = ["200", "400", "401", "500", "502", "503", "504"];

    expect(statuses("/v1/sca/projects")).toEqual(all);
    expect(statuses("/v1/projects/{project}/branches/{branch}/sca")).toEqual(all);
  });

  it("carries the managed param names on the build input's params schema", () => {
    const paramsSchema = buildOperation(generate()).requestBody.content["application/json"].schema.properties.params;

    expect(paramsSchema["x-krci-managed-params"]).toEqual([...BUILD_MANAGED_PARAM_NAMES]);
  });

  it("gives each Project, Branch, Deployment and Environment route the error envelope of each status that it sends", () => {
    const doc = generate();
    const errorSchemas = (path: string) =>
      Object.fromEntries(
        Object.entries(doc.paths?.[path]?.get?.responses ?? {})
          .filter(([status]) => status !== "200")
          .map(([status, response]) => [
            status,
            (response as { content: Record<string, { schema: { $ref: string } }> }).content["application/json"].schema
              .$ref,
          ])
      );
    const listErrors = {
      "400": "#/components/schemas/error.BAD_REQUEST",
      "401": "#/components/schemas/error.UNAUTHORIZED",
      "403": "#/components/schemas/error.FORBIDDEN",
      "500": "#/components/schemas/error.INTERNAL_SERVER_ERROR",
    };

    expect(errorSchemas("/v1/projects")).toEqual(listErrors);
    expect(errorSchemas("/v1/branches")).toEqual(listErrors);
    const itemErrors = { ...listErrors, "404": "#/components/schemas/error.NOT_FOUND" };
    expect(errorSchemas("/v1/projects/{project}")).toEqual(itemErrors);
    expect(errorSchemas("/v1/projects/{project}/branches")).toEqual(itemErrors);
    expect(errorSchemas("/v1/projects/{project}/branches/{branch}")).toEqual({
      ...itemErrors,
      "409": "#/components/schemas/error.CONFLICT",
    });
    expect(errorSchemas("/v1/deployments")).toEqual(listErrors);
    expect(errorSchemas("/v1/deployments/{deployment}")).toEqual(itemErrors);
    expect(errorSchemas("/v1/deployments/{deployment}/environments")).toEqual(itemErrors);
    expect(errorSchemas("/v1/deployments/{deployment}/environments/{environment}")).toEqual(itemErrors);
  });

  const parametersOf = (path: string) =>
    generate().paths?.[path]?.get?.parameters as unknown as {
      name: string;
      in: string;
      required?: boolean;
      schema: Record<string, unknown>;
    }[];

  const inputsOf = (path: string) =>
    parametersOf(path)
      .map(({ name, in: place, required }) => `${place} ${name}${required ? " required" : ""}`)
      .sort();

  it("states the inputs of the Deployment routes: the Deployment in the path, no filter, the limit of each collection", () => {
    const limit = parametersOf("/v1/deployments").find(({ name }) => name === "limit");

    expect(inputsOf("/v1/deployments")).toEqual(["query cursor", "query limit", "query namespace"]);
    expect(limit?.schema).toMatchObject({ type: "integer", minimum: 1, maximum: 100, default: 50 });
    expect(inputsOf("/v1/deployments/{deployment}")).toEqual(["path deployment required", "query namespace"]);
  });

  it("states the inputs of the Environment routes: the Deployment and the Environment in the path, no filter", () => {
    const limit = parametersOf("/v1/deployments/{deployment}/environments").find(({ name }) => name === "limit");

    expect(inputsOf("/v1/deployments/{deployment}/environments")).toEqual([
      "path deployment required",
      "query cursor",
      "query limit",
      "query namespace",
    ]);
    expect(limit?.schema).toMatchObject({ type: "integer", minimum: 1, maximum: 100, default: 50 });
    expect(inputsOf("/v1/deployments/{deployment}/environments/{environment}")).toEqual([
      "path deployment required",
      "path environment required",
      "query namespace",
    ]);
  });

  it("states the inputs of the Branch routes: the Project and the Branch in the path, no filter", () => {
    expect(inputsOf("/v1/projects/{project}/branches")).toEqual([
      "path project required",
      "query cursor",
      "query limit",
      "query namespace",
    ]);
    expect(inputsOf("/v1/projects/{project}/branches/{branch}")).toEqual([
      "path branch required",
      "path project required",
      "query namespace",
    ]);
  });

  it("states the inputs of the Branch find route: the Git branch name required, limit with default 20 and range 1 to 50", () => {
    const limit = parametersOf("/v1/branches").find(({ name }) => name === "limit");
    const name = parametersOf("/v1/branches").find(({ name: parameter }) => parameter === "name");

    expect(inputsOf("/v1/branches")).toEqual(["query cursor", "query limit", "query name required", "query namespace"]);
    expect(limit?.schema).toMatchObject({ type: "integer", minimum: 1, maximum: 50, default: 20 });
    expect(name?.schema).toMatchObject({ type: "string", minLength: 1, maxLength: 253 });
  });

  it("answers the Branch find route with the Branch object, `lastBuildRun` as PipelineRunBasic or null, and the archive state", () => {
    const doc = generate();
    const response = doc.paths?.["/v1/branches"]?.get?.responses?.["200"] as {
      content: Record<
        string,
        { schema: { required: string[]; properties: { items: { items: { required: string[]; properties: Schema } } } } }
      >;
    };
    const answer = response.content["application/json"].schema;
    const branchItem = doc.paths?.["/v1/projects/{project}/branches"]?.get?.responses?.["200"] as {
      content: Record<string, { schema: { properties: { items: { items: { properties: Schema } } } } }>;
    };
    const branchFields = Object.keys(branchItem.content["application/json"].schema.properties.items.items.properties);

    expect(answer.required).toEqual(["items", "nextCursor", "archive"]);
    expect(Object.keys(answer.properties.items.items.properties)).toEqual([...branchFields, "lastBuildRun"]);
    expect(answer.properties.items.items.required).toContain("lastBuildRun");
    expect(answer.properties.items.items.properties.lastBuildRun).toMatchObject({
      anyOf: [{ $ref: "#/components/schemas/PipelineRunBasic" }, { type: "null" }],
    });
    expect((answer.properties as unknown as Record<string, Schema>).archive.enum).toEqual([
      "ready",
      "notConfigured",
      "unreachable",
    ]);
  });

  it("states the inputs of the Project list: limit with default 50 and range 1 to 100, the Project types", () => {
    const parameters = parametersOf("/v1/projects");
    const limit = parameters.find(({ name }) => name === "limit");

    expect(parameters.map(({ name }) => name).sort()).toEqual(["cursor", "limit", "namespace", "search", "type"]);
    expect(parameters.filter(({ required }) => required)).toEqual([]);
    expect(limit?.schema).toMatchObject({ type: "integer", minimum: 1, maximum: 100, default: 50 });
    expect(parameters.find(({ name }) => name === "type")?.schema.enum).toEqual([
      "application",
      "autotest",
      "library",
      "infrastructure",
      "system",
    ]);
  });

  it("lists the Project, Branch, Deployment and Environment tags in each error schema", () => {
    const schemas = buildOpenApiDocument().components?.schemas ?? {};
    const errorSchemas = Object.entries(schemas).filter(([name]) => name.startsWith("error."));

    expect(errorSchemas.length).toBeGreaterThan(0);
    for (const [, schema] of errorSchemas) {
      const reasons = (schema as unknown as RewrittenSchema).properties.error.properties.reason["x-krci-reasons"];
      expect(reasons).toEqual(
        expect.arrayContaining([
          "branch_ambiguous",
          "branch_exists",
          "branch_not_found",
          "branch_not_ready",
          "branch_stale",
          "deployment_not_found",
          "environment_not_found",
          "project_not_found",
        ])
      );
    }
  });

  it("takes the Project and the Branch from the build path, not from the request body", () => {
    const operation = generate().paths?.[BUILD_PATH]?.post as unknown as {
      parameters: Array<{ name: string; in: string; required: boolean }>;
    };
    const schema = buildOperation(generate()).requestBody.content["application/json"].schema as {
      properties: Record<string, Record<string, unknown>>;
      required?: string[];
    };

    expect(operation.parameters.map(({ name, in: place, required }) => [name, place, required])).toEqual([
      ["project", "path", true],
      ["branch", "path", true],
    ]);
    expect(Object.keys(schema.properties).sort()).toEqual(["dryRun", "namespace", "params"]);
    expect(schema.properties.namespace).toMatchObject({
      type: "string",
      description: "Default: the default namespace of the Portal.",
    });
    expect(schema.required).toBeUndefined();
  });

  type Schema = Record<string, unknown>;

  const createdBuildSchema = () => {
    const response = buildOpenApiDocument().paths?.[BUILD_PATH]?.post?.responses?.["201"] as {
      content: Record<string, { schema: { oneOf?: Schema[]; anyOf?: Schema[] } }>;
    };
    const { schema } = response.content["application/json"];
    return (schema.oneOf ?? schema.anyOf ?? []).find(
      (member) => (member.properties as Record<string, { const?: string }>).kind.const === "created"
    ) as { properties: Record<string, Schema>; required: string[] };
  };

  it("answers the PipelineRun object and no row on a created build", () => {
    const created = createdBuildSchema();

    expect(created.properties.row).toBeUndefined();
    expect(Object.keys(created.properties.pipelineRun.properties as Schema)).toEqual([
      "name",
      "namespace",
      "project",
      "branch",
      "sourceBranch",
      "changeNumber",
      "changeUrl",
      "author",
      "type",
      "pipeline",
      "deployment",
      "environment",
      "status",
      "message",
      "startTime",
      "completionTime",
      "commitSha",
      "gitTag",
      "rerunOf",
      "autoDeploy",
      "versions",
      "origin",
      "portalUrl",
    ]);
    expect(created.required).toEqual(["kind", "pipelineRun"]);
  });

  it("requires autoDeploy, a boolean, and versions, a list or null, in the PipelineRun object", () => {
    const run = createdBuildSchema().properties.pipelineRun as unknown as {
      properties: Record<string, Schema>;
      required: string[];
    };

    expect(run.required).toEqual(expect.arrayContaining(["autoDeploy", "versions"]));
    expect(run.properties.autoDeploy).toMatchObject({ type: "boolean" });
    expect(run.properties.versions.anyOf).toEqual([expect.objectContaining({ type: "array" }), { type: "null" }]);
  });

  it("states the view of the PipelineRun read: basic or full, default full", () => {
    const view = parametersOf("/v1/pipelineruns/{name}").find(({ name }) => name === "view");

    expect(view).toMatchObject({ in: "query", schema: { type: "string", enum: ["basic", "full"], default: "full" } });
    expect(view?.required).toBeFalsy();
  });

  it("answers the PipelineRun read with the full object or PipelineRunBasic, each basic field required", () => {
    const doc = generate();
    const response = doc.paths?.["/v1/pipelineruns/{name}"]?.get?.responses?.["200"] as {
      content: Record<string, { schema: { anyOf: Schema[] } }>;
    };
    const [full, basic] = response.content["application/json"].schema.anyOf;
    const basicSchema = doc.components?.schemas?.PipelineRunBasic as {
      properties: Record<string, Schema>;
      required: string[];
    };
    const basicFields = [
      "name",
      "namespace",
      "project",
      "branch",
      "changeNumber",
      "type",
      "deployment",
      "environment",
      "status",
      "message",
      "startTime",
      "completionTime",
      "commitSha",
      "gitTag",
      "rerunOf",
      "portalUrl",
      "failureCause",
    ];

    expect(Object.keys(full.properties as Schema)).toEqual(expect.arrayContaining(["tasks", "results", "origin"]));
    expect(basic).toEqual({ $ref: "#/components/schemas/PipelineRunBasic" });
    expect(Object.keys(basicSchema.properties)).toEqual(basicFields);
    expect(basicSchema.required).toEqual(basicFields);
    expect(basicSchema.properties.failureCause.anyOf).toEqual([
      expect.objectContaining({ type: "object" }),
      { type: "null" },
    ]);
  });

  it("requires contractVersion, a string, in the config answer", () => {
    const response = generate().paths?.["/v1/config"]?.get?.responses?.["200"] as {
      content: Record<string, { schema: { properties: Record<string, Schema>; required: string[] } }>;
    };
    const { schema } = response.content["application/json"];

    expect(schema.properties.contractVersion).toMatchObject({ type: "string" });
    expect(schema.required).toContain("contractVersion");
  });

  it("documents the Branch create with a 201 answer, the 409 answer and the limit of its duplicate check", () => {
    const operation = buildOpenApiDocument().paths?.["/v1/projects/{project}/branches"]?.post;

    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(["201", "400", "401", "403", "404", "409", "500"])
    );
    expect(operation?.description).toContain("two simultaneous creates of one name can both create a Branch");
    expect(operation?.description).toContain("When the codebase operator refuses the second, the answer is 409");
    expect(operation?.description).toContain("`0.1.0-SNAPSHOT` gives `0.1.0-<name>-SNAPSHOT`");
  });

  function closedObjects(value: unknown, at: string): string[] {
    if (typeof value !== "object" || value === null) return [];
    const own = (value as Schema).additionalProperties === false ? [at] : [];
    return own.concat(Object.entries(value as Schema).flatMap(([key, child]) => closedObjects(child, `${at}/${key}`)));
  }

  it.each([
    ["build", BUILD_PATH, "post", "201"],
    ["start", "/v1/pipelineruns", "post", "201"],
    ["stop", "/v1/pipelineruns/{name}", "patch", "200"],
  ] as const)("the %s response has no closed object", (operation, path, method, status) => {
    const response = buildOpenApiDocument().paths?.[path]?.[method]?.responses?.[status];

    expect(response).toBeDefined();
    expect(closedObjects(response, operation)).toEqual([]);
  });

  it("has no closed object in any success response", () => {
    const closed = Object.entries(buildOpenApiDocument().paths ?? {}).flatMap(([path, item]) =>
      Object.entries(item ?? {}).flatMap(([method, operation]) =>
        Object.entries((operation as { responses?: Record<string, unknown> }).responses ?? {})
          .filter(([status]) => status.startsWith("2"))
          .flatMap(([status, response]) => closedObjects(response, `${method} ${path} ${status}`))
      )
    );

    expect(closed).toEqual([]);
  });

  it("gives each parameter the description of its schema", () => {
    const missing = Object.entries(buildOpenApiDocument().paths ?? {}).flatMap(([path, item]) =>
      Object.entries(item ?? {}).flatMap(([method, operation]) =>
        (
          (
            operation as {
              parameters?: Array<{ name: string; description?: string; schema?: { description?: string } }>;
            }
          ).parameters ?? []
        )
          .filter((parameter) => parameter.schema?.description !== undefined && parameter.description === undefined)
          .map((parameter) => `${method} ${path} ${parameter.name}`)
      )
    );

    expect(missing).toEqual([]);
  });
});
