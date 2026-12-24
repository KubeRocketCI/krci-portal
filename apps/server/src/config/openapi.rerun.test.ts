import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import {
  FakeRunHistory,
  type Json,
  type RunFixture,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  createResource: vi.fn(),
  checkSelfSubjectAccess: vi.fn(),
}));
const operations: string[] = [];

vi.mock("@my-project/trpc/clients/k8s/index.js", () => ({
  K8sClient: Object.assign(
    vi.fn(function () {
      return k8s;
    }),
    { fromToken: vi.fn(() => k8s) }
  ),
}));

const runHistoryPort = vi.hoisted(() => ({
  clientOf: ((): unknown => {
    throw new Error("no run history in this test");
  }) as (namespace: string) => unknown,
}));

vi.mock(
  "@my-project/trpc/clients/tektonResults/index.js",
  async (importActual) => ({
    ...(await importActual<object>()),
    createTektonResultsClient: (namespace: string) =>
      runHistoryPort.clientOf(namespace),
  })
);

const PIPELINE: Json = {
  apiVersion: "tekton.dev/v1",
  kind: "Pipeline",
  metadata: { name: "build-pipeline", namespace: "edp" },
  spec: {
    params: [
      { name: "version", type: "string" },
      { name: "targets", type: "array" },
    ],
  },
};
const SOURCE_NAME = "build-my-app-abc";
let app: FastifyInstance;
let history: FakeRunHistory;
let source: RunFixture;
let clusterRuns: RunFixture[];
let sourceManifest: Json;
let pipeline: Json;

beforeEach(async () => {
  vi.clearAllMocks();
  operations.length = 0;
  vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "edp");
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  k8s.checkSelfSubjectAccess.mockReset().mockResolvedValue(true);
  k8s.checkSelfSubjectAccess.mockImplementation(async () => {
    operations.push("access");
    return true;
  });
  source = {
    name: SOURCE_NAME,
    labels: {
      "app.edp.epam.com/pipelinetype": "build",
      "app.edp.epam.com/codebasebranch": "my-app-main",
    },
    pipeline: "build-pipeline",
    spec: {
      pipelineRef: { name: "build-pipeline" },
      params: [
        { name: "version", value: "old" },
        { name: "targets", value: ["linux", "mac"] },
      ],
    },
    results: [
      { name: "param-version", value: "old" },
      { name: "param-targets", value: ["linux", "mac"] },
    ],
  };
  sourceManifest = {
    apiVersion: "tekton.dev/v1",
    kind: "PipelineRun",
    metadata: {
      name: SOURCE_NAME,
      namespace: "edp",
      uid: `uid-${SOURCE_NAME}-`,
      creationTimestamp: "2026-12-10T10:00:00Z",
      labels: structuredClone(source.labels),
      annotations: {},
    },
    spec: {
      pipelineRef: { name: source.pipeline },
      params: [
        { name: "version", value: "old" },
        { name: "targets", value: ["linux", "mac"] },
      ],
    },
    status: { childReferences: [] },
  };
  pipeline = structuredClone(PIPELINE);
  clusterRuns = [source];
  k8s.getResource.mockImplementation(
    async (config: { kind: string }, name: string, namespace: string) => {
      operations.push(`get:${config.kind}`);
      if (config.kind === "Pipeline") {
        const metadata = pipeline.metadata as Json;
        if (name === metadata.name) {
          return { ...pipeline, metadata: { ...metadata, namespace } };
        }
        throw k8sApiError(404);
      }
      if (config.kind === "PipelineRun") {
        const found = clusterRuns.find((run) => run.name === name);
        if (found)
          return name === source.name
            ? structuredClone(sourceManifest)
            : sourceManifest;
        throw k8sApiError(404);
      }
      throw k8sApiError(404);
    }
  );
  k8s.createResource.mockImplementation(
    async (_config: unknown, _namespace: string, draft: Json) => {
      operations.push("create");
      const generated = {
        ...draft,
        metadata: {
          ...(draft.metadata as Json),
          uid: "created-rerun-uid",
          creationTimestamp: "2026-12-10T10:00:00Z",
        },
      } as Json;
      clusterRuns.push({
        name: (generated.metadata as Json).name as string,
        labels: (generated.metadata as Json).labels as Record<string, string>,
        pipeline: "build-pipeline",
      });
      return generated;
    }
  );
  history = new FakeRunHistory();
  runHistoryPort.clientOf = (namespace) => history.client(namespace);
  ({ app } = await createRestTestApp("warn"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function rerun(payload: Record<string, unknown>, name = SOURCE_NAME) {
  return app.inject({
    method: "POST",
    url: `/rest/v1/pipelineruns/${name}/reruns`,
    payload,
  });
}

describe("POST /rest/v1/pipelineruns/{name}/reruns", () => {
  it("copies the Source run, changing only the named text param, and answers 201", async () => {
    const res = await rerun({ params: { version: "new" } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      kind: "created",
      pipelineRun: { rerunOf: SOURCE_NAME, namespace: "edp", origin: "live" },
    });
    const draft = k8s.createResource.mock.calls[0][2] as Json;
    expect((draft.spec as Json).params).toEqual([
      { name: "targets", value: ["linux", "mac"] },
      { name: "version", value: "new" },
    ]);
    expect(
      ((draft.metadata as Json).labels as Record<string, string>)[
        "dashboard.tekton.dev/rerunOf"
      ]
    ).toBe(SOURCE_NAME);
    expect(operations).toEqual([
      "access",
      "get:PipelineRun",
      "get:Pipeline",
      "create",
    ]);
    expect(k8s.createResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "PipelineRun" }),
      "edp",
      expect.anything()
    );
    expect(
      res.json<{ pipelineRun: { name: string } }>().pipelineRun.name
    ).toMatch(/^r-build-my-app-abc-[a-z0-9]{4}$/);
  });

  it("binds git-creds to the secret of ssh-creds for a Source run of edp-tekton 0.30.0, also with a param override", async () => {
    (sourceManifest.spec as Json).workspaces = [
      { name: "ssh-creds", secret: { secretName: "ci-gitlab" } },
    ];

    const res = await rerun({ params: { version: "new" } });

    expect(res.statusCode).toBe(201);
    const draft = k8s.createResource.mock.calls[0][2] as Json;
    expect((draft.spec as Json).workspaces).toEqual([
      { name: "ssh-creds", secret: { secretName: "ci-gitlab" } },
      { name: "git-creds", secret: { secretName: "ci-gitlab" } },
    ]);
  });

  it("reads the archived Source run manifest when no live run exists", async () => {
    clusterRuns = [];
    history.archive(source);
    const res = await rerun({ dryRun: true });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      kind: "dryRun",
      manifest: {
        metadata: { labels: { "dashboard.tekton.dev/rerunOf": source.name } },
      },
    });
    expect(
      res.json<{ manifest: { spec: Json } }>().manifest.spec.params
    ).toEqual([
      { name: "version", value: "old" },
      { name: "targets", value: ["linux", "mac"] },
    ]);
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("uses the archived record of an ended live Source run when the watcher linked it", async () => {
    const resultUid = "716f0130-5c94-44f4-9090-8bb8202f4780";
    const recordUid = "816f0130-5c94-44f4-9090-8bb8202f4780";
    const ended: RunFixture = {
      ...source,
      condition: { type: "Succeeded", status: "True", reason: "Succeeded" },
      spec: {
        ...(sourceManifest.spec as Json),
        params: [{ name: "version", value: "archived" }],
      },
      stored: { resultUid, recordUid },
    };
    sourceManifest = structuredClone(sourceManifest);
    (sourceManifest.metadata as Json).annotations = {
      "results.tekton.dev/result": `edp/results/${resultUid}`,
      "results.tekton.dev/record": `edp/results/${resultUid}/records/${recordUid}`,
    };
    (sourceManifest.status as Json).conditions = [
      { type: "Succeeded", status: "True", reason: "Succeeded" },
    ];
    sourceManifest.spec = {
      pipelineRef: { name: "build-pipeline" },
      params: [{ name: "version", value: "live" }],
    };
    clusterRuns = [ended];
    history.archive(ended, resultUid);
    const res = await rerun({ dryRun: true });
    expect(res.statusCode).toBe(201);
    expect(
      res.json<{ manifest: { spec: Json } }>().manifest.spec.params
    ).toEqual([{ name: "version", value: "archived" }]);
  });

  it("refuses an undeclared param and an array param with a public tag", async () => {
    for (const [param, type] of [
      ["missing", undefined],
      ["targets", "array"],
    ] as const) {
      const res = await rerun({ params: { [param]: "changed" } });
      expect(res.statusCode).toBe(400);
      const body = res.json<RestErrorBody>();
      expect(body.error.reason).toBe("param_not_declared");
      expect(body.error.message).toContain(
        `The Pipeline build-pipeline does not declare the parameter ${param}`
      );
      if (type) expect(body.error.message).toContain(type);
    }
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("copies an array param without a text override", async () => {
    const res = await rerun({ dryRun: true });
    expect(res.statusCode).toBe(201);
    expect(
      res.json<{ manifest: { spec: Json } }>().manifest.spec.params
    ).toEqual(
      expect.arrayContaining([{ name: "targets", value: ["linux", "mac"] }])
    );
  });

  it("checks create access before reading the Source run, including for a dry run", async () => {
    k8s.checkSelfSubjectAccess.mockImplementationOnce(async () => {
      operations.push("access");
      return false;
    });
    const response = await rerun({ dryRun: true });
    expect(response.statusCode).toBe(403);
    expect(response.json<RestErrorBody>().error.reason).toBe(
      "permission_denied"
    );
    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(operations).toEqual(["access"]);
  });

  it.each([
    ["build", "git-source-revision"],
    ["review", "changeNumber"],
    ["deploy", "APPLICATIONS_PAYLOAD"],
    ["clean", "CDSTAGE"],
  ])("refuses an override of the managed %s param %s", async (type, param) => {
    source.labels!["app.edp.epam.com/pipelinetype"] = type;
    (sourceManifest.metadata as Json).labels = source.labels;
    const res = await rerun({ params: { [param]: "other" } });
    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error.reason).toBe(
      "managed_param_override"
    );
    expect(res.json<RestErrorBody>().error.message).toBe(
      `The Portal manages the parameter ${param} for this run type. Remove it from the request.`
    );
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("allows an unknown run type and a Source run without a type label", async () => {
    source.labels = {};
    (sourceManifest.metadata as Json).labels = {};
    const res = await rerun({ dryRun: true });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ kind: "dryRun" });
  });

  it("adds a newly declared text param and leaves the Source run unchanged", async () => {
    (pipeline.spec as Json).params = [
      ...((pipeline.spec as Json).params as Json[]),
      { name: "extra" },
    ];
    const res = await rerun({ params: { extra: "value" }, dryRun: true });
    expect(res.statusCode).toBe(201);
    expect(
      res.json<{ manifest: { spec: Json } }>().manifest.spec.params
    ).toEqual([
      { name: "extra", value: "value" },
      { name: "targets", value: ["linux", "mac"] },
      { name: "version", value: "old" },
    ]);
    expect((sourceManifest.spec as Json).params).toEqual([
      { name: "version", value: "old" },
      { name: "targets", value: ["linux", "mac"] },
    ]);
  });

  it("gives pipeline_not_found when the Source Pipeline has been removed", async () => {
    (source.spec as Json).pipelineRef = { name: "removed-pipeline" };
    (sourceManifest.spec as Json).pipelineRef = { name: "removed-pipeline" };
    const res = await rerun({ params: { version: "new" } });
    expect(res.statusCode).toBe(404);
    expect(res.json<RestErrorBody>().error.reason).toBe("pipeline_not_found");
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it.each([{}, { params: {} }])(
    "gives pipeline_not_found when no param is overridden and the Pipeline is missing (%j)",
    async (payload) => {
      (sourceManifest.spec as Json).pipelineRef = { name: "removed-pipeline" };
      const dry = await rerun({ ...payload, dryRun: true });
      expect(dry.statusCode).toBe(404);
      expect(dry.json<RestErrorBody>().error.reason).toBe("pipeline_not_found");
      const created = await rerun(payload);
      expect(created.statusCode).toBe(404);
      expect(created.json<RestErrorBody>().error.reason).toBe(
        "pipeline_not_found"
      );
      expect(k8s.createResource).not.toHaveBeenCalled();
    }
  );

  it.each([{}, { params: { version: "new" } }])(
    "gives permission_denied when the Pipeline read is denied (%j)",
    async (payload) => {
      const getResource = k8s.getResource.getMockImplementation()!;
      k8s.getResource.mockImplementation(
        async (config: { kind: string }, name: string, namespace: string) => {
          if (config.kind === "Pipeline") throw k8sApiError(403);
          return getResource(config, name, namespace);
        }
      );
      const res = await rerun(payload);
      expect(res.statusCode).toBe(403);
      const body = res.json<RestErrorBody>();
      expect(body.error.reason).toBe("permission_denied");
      expect(body.error.message).toContain("permission to get Pipelines");
      expect(k8s.createResource).not.toHaveBeenCalled();
    }
  );

  it("copies queue history without pausing a Rerun when the old queue is gone", async () => {
    (sourceManifest.metadata as Json).annotations = {
      "app.edp.epam.com/queue": "build-queue",
      "app.edp.epam.com/queue-lane": "my-app-main",
    };
    (sourceManifest.spec as Json).status = "CancelledRunFinally";
    const res = await rerun({});
    expect(res.statusCode).toBe(201);
    const draft = k8s.createResource.mock.calls[0][2] as Json;
    expect(draft.spec as Json).not.toHaveProperty("status");
    expect((draft.metadata as Json).annotations).toMatchObject({
      "app.edp.epam.com/queue": "build-queue",
    });
    const dry = await rerun({ dryRun: true });
    expect(
      dry.json<{ manifest: { spec: Json } }>().manifest.spec
    ).not.toHaveProperty("status");
  });

  it("sets no status when the Source run has no queue annotation", async () => {
    (sourceManifest.spec as Json).status = "CancelledRunFinally";
    const res = await rerun({ dryRun: true });
    expect(
      res.json<{ manifest: { spec: Json } }>().manifest.spec
    ).not.toHaveProperty("status");
  });

  it("creates a Rerun of a Build run with a Branch label and no Project label, with no Branch guard", async () => {
    const res = await rerun({});
    expect(res.statusCode).toBe(201);
    expect(k8s.createResource).toHaveBeenCalledTimes(1);
    expect(operations).toEqual([
      "access",
      "get:PipelineRun",
      "get:Pipeline",
      "create",
    ]);
  });

  it("gives the read's not-found tag for a Source run in neither store", async () => {
    clusterRuns = [];
    const res = await rerun({});
    expect(res.statusCode).toBe(404);
    expect(res.json<RestErrorBody>().error.reason).toBe(
      "pipelinerun_not_found"
    );
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("refuses a non-text param of an embedded Pipeline without a cluster Pipeline read", async () => {
    source.spec = {
      pipelineSpec: { params: [{ name: "targets", type: "array" }] },
      params: (source.spec as Json).params,
    };
    sourceManifest.spec = structuredClone(source.spec);
    const res = await rerun({ params: { targets: "new" } });
    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error.reason).toBe("param_not_declared");
  });

  it("allows overrides for a resolver reference whose Pipeline cannot be read", async () => {
    source.spec = {
      pipelineRef: { resolver: "git" },
      params: (source.spec as Json).params,
    };
    sourceManifest.spec = structuredClone(source.spec);
    const res = await rerun({ params: { extra: "value" }, dryRun: true });
    expect(res.statusCode).toBe(201);
    expect(k8s.getResource).toHaveBeenCalledTimes(1);
  });

  it("rejects unexpected input fields before reading the Source run", async () => {
    const res = await rerun({ foo: "bar" });
    expect(res.statusCode).toBe(400);
    expect(k8s.getResource).not.toHaveBeenCalled();
  });

  it("preserves the immediate Source run name on a Rerun of a Rerun", async () => {
    const sourceName = "r-build-my-app-abc-a1b2";
    const next = structuredClone(sourceManifest);
    (next.metadata as Json).name = sourceName;
    (next.spec as Json).pipelineRef = { name: undefined, resolver: "git" };
    (next.metadata as Json).labels = {
      "app.edp.epam.com/pipelinetype": "build",
    };
    k8s.getResource.mockImplementation(
      async (config: { kind: string }, name: string) => {
        if (config.kind === "PipelineRun" && name === sourceName) return next;
        throw k8sApiError(404);
      }
    );
    const res = await rerun({ dryRun: true }, sourceName);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      kind: "dryRun",
      manifest: {
        metadata: { labels: { "dashboard.tekton.dev/rerunOf": sourceName } },
      },
    });
  });
});
