import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import {
  createdFromDraft,
  GENERATED_SUFFIX,
} from "./__fixtures__/pipelineRunStores.js";
import {
  gitServerOf,
  gitTriggerTemplate,
  HTTPS_GIT_SERVER,
  SSH_GIT_SERVER,
} from "./__fixtures__/gitSource.js";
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

describe("POST /rest/v1/pipelineruns: the Git source of the run", () => {
  const TEMPLATE_LABEL = {
    "app.edp.epam.com/triggertemplate": "gitlab-build-template",
  };

  const NEW_TEMPLATE = gitTriggerTemplate(
    "gitlab-build-template",
    "git-creds",
    "$(tt.params.gitSecretName)"
  );
  const OLD_TEMPLATE = gitTriggerTemplate(
    "gitlab-build-template",
    "ssh-creds",
    "ci-gitlab"
  );
  const gitServer = (spec: Record<string, unknown>) =>
    gitServerOf("gitlab", "gitlab.example.com", spec);
  const SSH_SERVER = gitServer(SSH_GIT_SERVER);
  const HTTPS_SERVER = gitServer(HTTPS_GIT_SERVER);

  let resources: Record<string, { metadata: { name: string } } | undefined>;
  let reads: string[];

  beforeEach(() => {
    reads = [];
    resources = {
      Pipeline: {
        ...PIPELINE,
        metadata: { name: "foo-build", labels: TEMPLATE_LABEL },
        spec: { params: [{ name: "git-source-url", type: "string" }] },
      } as never,
      TriggerTemplate: NEW_TEMPLATE,
      Codebase: {
        metadata: { name: "my-app" },
        spec: { gitServer: "gitlab", gitUrlPath: "/org/my-app" },
      } as never,
      GitServer: SSH_SERVER,
    };
    k8s.getResource.mockImplementation(
      async (config: { kind: string }, name: string) => {
        reads.push(config.kind);
        const resource = resources[config.kind];
        if (resource?.metadata.name !== name) throw k8sApiError(404);
        return resource;
      }
    );
  });

  function gitSourceOfDraft() {
    const { spec } = k8s.createResource.mock.calls[0][2] as {
      spec: {
        params: { name: string; value: string }[];
        workspaces: { name: string; secret: { secretName: string } }[];
      };
    };
    return {
      url: spec.params.find(({ name }) => name === "git-source-url")?.value,
      workspaces: spec.workspaces,
    };
  }

  const REQUEST = {
    namespace: "edp",
    pipeline: "foo-build",
    params: { CODEBASE_NAME: "my-app" },
  };

  it("edp-tekton 0.31.0, GitServer with nameSshKeySecret: its secret and the SSH URL of the Project", async () => {
    const res = await start(REQUEST);

    expect(res.statusCode).toBe(201);
    expect(gitSourceOfDraft()).toEqual({
      url: "git@gitlab.example.com:org/my-app",
      workspaces: [{ name: "git-creds", secret: { secretName: "ci-git" } }],
    });
  });

  it("edp-tekton 0.31.0, GitServer with secretRef: its secret and the HTTPS URL of the Project", async () => {
    resources.GitServer = HTTPS_SERVER;

    const res = await start(REQUEST);

    expect(res.statusCode).toBe(201);
    expect(gitSourceOfDraft()).toEqual({
      url: "https://gitlab.example.com/org/my-app.git",
      workspaces: [{ name: "git-creds", secret: { secretName: "git-token" } }],
    });
  });

  it("keeps a clone URL of the request", async () => {
    const res = await start({
      ...REQUEST,
      params: {
        ...REQUEST.params,
        "git-source-url": "git@gitlab.example.com:fork/my-app",
      },
    });

    expect(res.statusCode).toBe(201);
    expect(gitSourceOfDraft().url).toBe("git@gitlab.example.com:fork/my-app");
  });

  it("a dry run answers the manifest with the secret of the GitServer", async () => {
    const res = await start({ ...REQUEST, dryRun: true });

    expect(res.statusCode).toBe(201);
    expect(
      res.json<{ manifest: { spec: { workspaces: unknown[] } } }>().manifest
        .spec.workspaces
    ).toEqual([{ name: "git-creds", secret: { secretName: "ci-git" } }]);
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("edp-tekton 0.30.0: starts the run with the secret of the TriggerTemplate and reads no Project and no GitServer", async () => {
    resources.TriggerTemplate = OLD_TEMPLATE;

    const res = await start({ namespace: "edp", pipeline: "foo-build" });

    expect(res.statusCode).toBe(201);
    expect(gitSourceOfDraft()).toEqual({
      url: "",
      workspaces: [{ name: "ssh-creds", secret: { secretName: "ci-gitlab" } }],
    });
    expect(reads).toEqual(["Pipeline", "TriggerTemplate"]);
  });

  it.each([{ dryRun: false }, { dryRun: true }])(
    "edp-tekton 0.31.0, no CODEBASE_NAME, dryRun $dryRun: 400 invalid_input that names the param, and no run",
    async ({ dryRun }) => {
      const res = await start({
        namespace: "edp",
        pipeline: "foo-build",
        dryRun,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json<RestErrorBody>().error).toEqual({
        code: "BAD_REQUEST",
        reason: "invalid_input",
        message:
          "The input is not valid. `params.CODEBASE_NAME` is required: " +
          "it names the Project whose Git server gives the Git secret.",
      });
      expect(reads).toEqual(["Pipeline", "TriggerTemplate"]);
      expect(k8s.createResource).not.toHaveBeenCalled();
    }
  );

  it("an unknown Project gives 404 project_not_found", async () => {
    resources.Codebase = undefined;

    const res = await start(REQUEST);

    expect(res.statusCode).toBe(404);
    expect(res.json<RestErrorBody>().error).toEqual({
      code: "NOT_FOUND",
      reason: "project_not_found",
      message: "The namespace edp has no Project my-app.",
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a Project whose GitServer does not exist gives 404 git_server_not_found", async () => {
    resources.GitServer = undefined;

    const res = await start(REQUEST);

    expect(res.statusCode).toBe(404);
    expect(res.json<RestErrorBody>().error.reason).toBe("git_server_not_found");
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a clone URL of the request that is not HTTPS, with a GitServer with secretRef: 400 invalid_input", async () => {
    resources.GitServer = HTTPS_SERVER;

    const res = await start({
      ...REQUEST,
      params: {
        ...REQUEST.params,
        "git-source-url": "git@gitlab.example.com:org/my-app",
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error).toEqual({
      code: "BAD_REQUEST",
      reason: "invalid_input",
      message:
        "The input is not valid. `params.git-source-url` must be an HTTPS URL: " +
        "the Git server of the Project uses HTTPS.",
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a GitServer that names no secret gives 400 invalid_input and no run", async () => {
    resources.GitServer = gitServer({});

    const res = await start(REQUEST);

    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error.message).toBe(
      "The input is not valid. `params.CODEBASE_NAME` names a Project whose Git server has no secret."
    );
    expect(k8s.createResource).not.toHaveBeenCalled();
  });
});
