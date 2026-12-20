import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import {
  createdFromDraft,
  GENERATED_SUFFIX,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  logLineOf,
  PERMISSION_ADVICE,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  createResource: vi.fn(),
  checkSelfSubjectAccess: vi.fn(),
}));

vi.mock("@my-project/trpc/clients/k8s/index.js", () => ({
  K8sClient: Object.assign(
    vi.fn(function () {
      return k8s;
    }),
    { fromToken: vi.fn(() => k8s) }
  ),
}));

const PIPELINE = {
  apiVersion: "tekton.dev/v1",
  kind: "Pipeline",
  metadata: { name: "foo-build", labels: {} },
  spec: { params: [] },
};

const BUILD_TYPE = { "app.edp.epam.com/pipelinetype": "build" };

const RUN_NAME = `foo-build-run-${GENERATED_SUFFIX}`;

let app: FastifyInstance;
let logLines: string[];

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  k8s.getResource.mockReset();
  k8s.createResource.mockReset();
  k8s.checkSelfSubjectAccess.mockReset();
  k8s.checkSelfSubjectAccess.mockResolvedValue(true);
  // Each namespace has the Pipeline.
  k8s.getResource.mockImplementation(
    async (config: { kind: string }, name: string, namespace: string) => {
      if (config.kind !== "Pipeline" || name !== PIPELINE.metadata.name) {
        throw k8sApiError(404);
      }
      return { ...PIPELINE, metadata: { ...PIPELINE.metadata, namespace } };
    }
  );
  k8s.createResource.mockImplementation(
    async (_config: unknown, _namespace: string, draft: never) =>
      createdFromDraft(draft)
  );
  ({ app, logLines } = await createRestTestApp("warn"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function start(
  payload: Record<string, unknown>,
  url = "/rest/v1/pipelineruns"
) {
  return app.inject({
    method: "POST",
    url,
    payload,
  });
}

interface CreatedBody {
  kind: "created";
  pipelineRun: Record<string, unknown>;
}

describe("POST /rest/v1/pipelineruns: the new run", () => {
  it("a request with a namespace answers 201 with the PipelineRun object of the new run and no row", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "team-a");

    const res = await start({
      namespace: "edp",
      pipeline: "foo-build",
      labels: BUILD_TYPE,
    });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>()).toEqual({
      kind: "created",
      pipelineRun: {
        name: RUN_NAME,
        namespace: "edp",
        project: null,
        branch: null,
        sourceBranch: null,
        changeNumber: null,
        changeUrl: null,
        author: null,
        type: "build",
        pipeline: "foo-build",
        deployment: null,
        environment: null,
        status: "Pending",
        message: null,
        startTime: null,
        completionTime: null,
        commitSha: null,
        gitTag: null,
        rerunOf: null,
        autoDeploy: false,
        versions: null,
        origin: "live",
        portalUrl: `http://localhost:8000/c/main/cicd/pipelineruns/edp/${RUN_NAME}`,
      },
    });
    expect(k8s.createResource).toHaveBeenCalledWith(
      expect.anything(),
      "edp",
      expect.anything()
    );
  });

  it("a request with no namespace starts the run in the default namespace of the Portal", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "team-a");

    const res = await start({ pipeline: "foo-build" });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun).toMatchObject({
      name: RUN_NAME,
      namespace: "team-a",
      portalUrl: `http://localhost:8000/c/main/cicd/pipelineruns/team-a/${RUN_NAME}`,
    });
    expect(k8s.getResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "Pipeline" }),
      "foo-build",
      "team-a"
    );
    expect(k8s.createResource).toHaveBeenCalledWith(
      expect.anything(),
      "team-a",
      expect.anything()
    );
  });

  it("a request with a namespace starts the run on a Portal with no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    const res = await start({ namespace: "edp", pipeline: "foo-build" });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun.namespace).toBe("edp");
  });

  it("a dry run with no namespace answers 201 with the manifest of the default namespace and creates nothing", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "team-a");

    const res = await start({ pipeline: "foo-build", dryRun: true });

    expect(res.statusCode).toBe(201);
    const body = res.json<{ manifest: { metadata: { namespace: string } } }>();
    expect(Object.keys(body)).toEqual(["kind", "manifest"]);
    expect(body.manifest.metadata.namespace).toBe("team-a");
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a request with no namespace on a Portal with no default namespace gives the input error of the build route and starts nothing", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    const res = await start({ pipeline: "foo-build" });

    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error).toEqual({
      code: "BAD_REQUEST",
      reason: "invalid_input",
      message:
        "The input is not valid. `namespace` is required: the Portal has no default namespace.",
    });
    expect(res.body).not.toContain("DEFAULT_CLUSTER_NAMESPACE");
    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(k8s.createResource).not.toHaveBeenCalled();
  });
  it("answers 404 for POST /rest/v1/pipelineruns/start and starts nothing", async () => {
    const res = await start(
      { pipeline: "foo-build" },
      "/rest/v1/pipelineruns/start"
    );

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not Found" },
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });
});

describe("POST /rest/v1/pipelineruns: permission faults", () => {
  it.each([false, true])(
    "a Caller who cannot create PipelineRuns gets 403 permission_denied, reads nothing and logs the internal error (dryRun %s)",
    async (dryRun) => {
      k8s.checkSelfSubjectAccess.mockResolvedValue(false);

      const res = await start({
        namespace: "edp",
        pipeline: "foo-build",
        dryRun,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json<RestErrorBody>()).toEqual({
        error: {
          code: "FORBIDDEN",
          reason: "permission_denied",
          message: `The Caller has no permission to create PipelineRuns in the namespace edp. ${PERMISSION_ADVICE}`,
        },
      });
      expect(k8s.getResource).not.toHaveBeenCalled();
      expect(k8s.createResource).not.toHaveBeenCalled();
      expect(
        logLineOf(
          logLines,
          res,
          "cannot create PipelineRuns in namespace 'edp'"
        )
      ).toBeDefined();
    }
  );

  it("a Kubernetes 403 on the create after an allowed review stays a plain 403", async () => {
    k8s.createResource.mockRejectedValue(k8sApiError(403));

    const res = await start({ namespace: "edp", pipeline: "foo-build" });

    expect(res.statusCode).toBe(403);
    expect(res.json<RestErrorBody>()).toEqual({
      error: { code: "FORBIDDEN", message: "Forbidden" },
    });
  });

  it("a Kubernetes 401 on the access review gives 401 unauthenticated and reads nothing", async () => {
    k8s.checkSelfSubjectAccess.mockRejectedValue(k8sApiError(401));

    const res = await start({ namespace: "edp", pipeline: "foo-build" });

    expect(res.statusCode).toBe(401);
    expect(res.json<RestErrorBody>().error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expect(k8s.getResource).not.toHaveBeenCalled();
  });
});
