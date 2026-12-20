import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  createDeployPipelineRunDraft,
  type CDPipeline,
  type PipelineRun,
  type Stage,
} from "@my-project/shared";
import {
  argoApplicationObject,
  cdPipelineObject,
  codebaseBranchObject,
  codebaseImageStreamObject,
  deployTriggerTemplateObject,
  FakeResources,
  stageObject,
  type ImageStreamTagFixture,
} from "./__fixtures__/k8sResources.js";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import {
  pipelineRunObject,
  type RunFixture,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  expectInvalidInput,
  expectNoInternalText,
  logLineOf,
  PERMISSION_ADVICE,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  listAllResources: vi.fn(),
  createResource: vi.fn(),
  checkSelfSubjectAccess: vi.fn(),
  getSelfSubjectReview: vi.fn(),
}));

vi.mock("@my-project/trpc/clients/k8s/index.js", () => ({
  K8sClient: Object.assign(
    vi.fn(function () {
      return k8s;
    }),
    { fromToken: vi.fn(() => k8s) }
  ),
}));

let app: FastifyInstance;
let cluster: FakeResources;
let logLines: string[];

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "edp");
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  cluster = new FakeResources();
  cluster.install(k8s);

  ({ app, logLines } = await createRestTestApp("warn"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

interface VersionInput {
  project: string;
  version: string;
  customValues?: boolean;
}

function deploy(
  body: Record<string, unknown>,
  deployment = "demo",
  environment = "dev"
) {
  return app.inject({
    method: "POST",
    url: `/rest/v1/deployments/${deployment}/environments/${environment}/deploys`,
    payload: body,
  });
}

const DIGEST_A = `sha256:${"a".repeat(64)}`;
const DIGEST_B = `sha256:${"b".repeat(64)}`;
const DIGEST_C = `sha256:${"c".repeat(64)}`;

const SEVERAL_SOURCES = [
  {
    repoURL: "https://git.example.com/team/values.git",
    targetRevision: "main",
    ref: "values",
  },
  {
    repoURL: "https://git.example.com/team/api-app.git",
    path: "deploy-templates",
    targetRevision: "main",
    helm: {
      valueFiles: ["$values/dev/api-app.yaml"],
      parameters: [{ name: "image.tag", value: "0.9.0" }],
    },
  },
];

function tags(...names: string[]): ImageStreamTagFixture[] {
  return names.map((name, index) => ({
    name,
    created: `2026-12-10T10:${String(index).padStart(2, "0")}:00Z`,
  }));
}

function addDemo(
  options: {
    applications?: string[];
    applicationsToPromote?: string[];
  } = {}
) {
  cluster.add(
    cdPipelineObject({
      name: "demo",
      applications: options.applications ?? ["api-app"],
      applicationsToPromote: options.applicationsToPromote ?? [],
    }),
    stageObject({ deployment: "demo", environment: "dev", order: 0 }),
    stageObject({ deployment: "demo", environment: "qa", order: 1 }),
    deployTriggerTemplateObject({ name: "deploy" })
  );
}

function addBranch(
  project: string,
  streamTags: ImageStreamTagFixture[],
  branch = "main"
) {
  const resource = `${project}-${branch}`;
  cluster.add(
    codebaseBranchObject({ name: resource, project, branch }),
    codebaseImageStreamObject({
      name: resource,
      project,
      branchResource: resource,
      tags: streamTags,
    })
  );
}

function objectOf(name: string, kind: string): unknown {
  return cluster
    .objectsOf(kind)
    .find((object) => (object.metadata as { name: string }).name === name);
}

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: the run", () => {
  it("answers a dry run with 201 and the manifest of the shared Deploy run builder for the same input", async () => {
    addDemo({ applications: ["api-app", "web-app"] });
    addBranch("api-app", [{ name: "1.4.2", digest: DIGEST_A }]);
    addBranch("web-app", tags("2.0.0"));
    cluster.add(
      argoApplicationObject({
        deployment: "demo",
        environment: "dev",
        project: "web-app",
      })
    );
    const versions: VersionInput[] = [
      { project: "web-app", version: "2.0.0" },
      { project: "api-app", version: "1.4.2", customValues: true },
    ];

    const response = await deploy({ versions, dryRun: true });

    expect(response.statusCode, response.body).toBe(201);
    const body = response.json() as {
      kind: string;
      manifest: PipelineRun;
    };
    expect(body.kind).toBe("dryRun");
    const template = (
      objectOf("deploy", "TriggerTemplate") as {
        spec: { resourcetemplates: unknown[] };
      }
    ).spec.resourcetemplates[0] as PipelineRun;
    const expected = createDeployPipelineRunDraft({
      cdPipeline: objectOf("demo", "CDPipeline") as CDPipeline,
      stage: objectOf("demo-dev", "Stage") as Stage,
      pipelineRunTemplate: template,
      appPayload: {
        "api-app": {
          imageTag: "1.4.2",
          customValues: true,
          imageDigest: DIGEST_A,
        },
        "web-app": { imageTag: "2.0.0", customValues: false },
      },
    });
    expect(body.manifest.metadata.name).toMatch(
      /^deploy-demo-dev-[0-9a-f]{4}$/
    );
    expect({
      ...body.manifest,
      metadata: { ...body.manifest.metadata, name: expected.metadata.name },
    }).toEqual({
      ...expected,
      metadata: { ...expected.metadata, namespace: "edp" },
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
    expect(logLines).toEqual([]);
  });
});

const ONE_VERSION = { versions: [{ project: "api-app", version: "1.0.0" }] };

interface Manifest {
  metadata: { name: string; labels: Record<string, string> };
  spec: { params: { name: string; value: string }[] };
}

async function dryRun(
  body: Record<string, unknown>,
  deployment = "demo",
  environment = "dev"
): Promise<Manifest> {
  const response = await deploy(
    { ...body, dryRun: true },
    deployment,
    environment
  );
  expect(response.statusCode, response.body).toBe(201);
  return (response.json() as { manifest: Manifest }).manifest;
}

function paramsOf(manifest: Manifest): Record<string, string> {
  return Object.fromEntries(
    manifest.spec.params.map(({ name, value }) => [name, value])
  );
}

function payloadOf(manifest: Manifest): unknown {
  return JSON.parse(paramsOf(manifest).APPLICATIONS_PAYLOAD);
}

function running(
  name: string,
  type: string,
  over: Partial<RunFixture> = {}
): RunFixture {
  return {
    name,
    labels: {
      "app.edp.epam.com/cdpipeline": "demo",
      "app.edp.epam.com/cdstage": "demo-dev",
      "app.edp.epam.com/pipelinetype": type,
    },
    condition: { type: "Succeeded", status: "Unknown", reason: "Running" },
    startTime: "2026-12-10T10:00:01Z",
    ...over,
  };
}

function expectError(
  response: { statusCode: number; json: () => unknown; body: string },
  status: number,
  error: RestErrorBody["error"]
): void {
  expect(response.statusCode, response.body).toBe(status);
  expect((response.json() as RestErrorBody).error).toEqual(error);
  expectNoInternalText(response.body);
}

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: labels, params and payload", () => {
  it("writes the labels and the params that the Portal page writes", async () => {
    addDemo({ applications: ["api-app", "web-app"] });
    addBranch("api-app", tags("1.0.0"));
    addBranch("web-app", tags("2.0.0"));

    const manifest = await dryRun({
      versions: [
        { project: "web-app", version: "2.0.0", customValues: true },
        { project: "api-app", version: "1.0.0", customValues: false },
      ],
    });

    expect(manifest.metadata.labels).toEqual({
      "app.edp.epam.com/cdpipeline": "demo",
      "app.edp.epam.com/cdstage": "demo-dev",
      "app.edp.epam.com/stage": "demo-dev",
      "app.edp.epam.com/pipelinetype": "deploy",
    });
    expect(manifest.metadata).not.toHaveProperty("generateName");
    expect(paramsOf(manifest)).toEqual({
      APPLICATIONS_PAYLOAD:
        '{"api-app":{"imageTag":"1.0.0","customValues":false},"web-app":{"imageTag":"2.0.0","customValues":true}}',
      CDSTAGE: "dev",
      CDPIPELINE: "demo",
      KUBECONFIG_SECRET_NAME: "in-cluster",
    });
  });

  it("writes the resource name of the Environment into the labels and the Environment name into CDSTAGE, and the cluster name into KUBECONFIG_SECRET_NAME", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", applications: ["api-app"] }),
      stageObject({
        deployment: "demo",
        environment: "QA_Europe",
        order: 0,
        resourceName: "demo-qa-europe",
        cluster: "prod-eu",
      }),
      deployTriggerTemplateObject({ name: "deploy" })
    );
    addBranch("api-app", tags("1.0.0"));

    const manifest = await dryRun(ONE_VERSION, "demo", "QA_Europe");

    expect(manifest.metadata.labels).toMatchObject({
      "app.edp.epam.com/cdstage": "demo-qa-europe",
      "app.edp.epam.com/stage": "demo-qa-europe",
    });
    expect(paramsOf(manifest)).toMatchObject({
      CDSTAGE: "QA_Europe",
      KUBECONFIG_SECRET_NAME: "prod-eu",
    });
  });

  it("cuts the run name to 63 characters and keeps the random suffix", async () => {
    const deployment = "d".repeat(40);
    cluster.add(
      cdPipelineObject({ name: deployment, applications: ["api-app"] }),
      stageObject({ deployment, environment: "e".repeat(30), order: 0 }),
      deployTriggerTemplateObject({ name: "deploy" })
    );
    addBranch("api-app", tags("1.0.0"));

    const manifest = await dryRun(ONE_VERSION, deployment, "e".repeat(30));

    expect(manifest.metadata.name).toHaveLength(63);
    expect(manifest.metadata.name).toMatch(/^deploy-d+-e*-[0-9a-f]{4}$/);
  });

  it("builds the run from the TriggerTemplate that the Environment names", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", applications: ["api-app"] }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        triggerTemplate: "deploy-with-approve",
      }),
      deployTriggerTemplateObject({ name: "deploy" }),
      deployTriggerTemplateObject({ name: "deploy-with-approve" })
    );
    addBranch("api-app", tags("1.0.0"));

    const manifest = (await dryRun(ONE_VERSION)) as Manifest & {
      spec: { pipelineRef: { name: string } };
    };

    expect(manifest.spec.pipelineRef).toEqual({ name: "deploy-with-approve" });
  });

  it.each(["Manual", "Auto", "Auto-stable"])(
    "starts a Deploy run on an Environment with the trigger type %s",
    async (triggerType) => {
      cluster.add(
        cdPipelineObject({ name: "demo", applications: ["api-app"] }),
        stageObject({
          deployment: "demo",
          environment: "dev",
          order: 0,
          triggerType,
        }),
        deployTriggerTemplateObject({ name: "deploy" })
      );
      addBranch("api-app", tags("1.0.0"));

      const response = await deploy(ONE_VERSION);

      expect(response.statusCode, response.body).toBe(201);
    }
  );

  it("takes the digest of the Version from the source stream, and gives no digest for a tag with none", async () => {
    addDemo({ applications: ["api-app", "web-app"] });
    addBranch("api-app", [{ name: "1.0.0", digest: DIGEST_A }]);
    addBranch("web-app", [{ name: "2.0.0" }]);

    const manifest = await dryRun({
      versions: [
        { project: "api-app", version: "1.0.0", customValues: false },
        { project: "web-app", version: "2.0.0", customValues: false },
      ],
    });

    expect(payloadOf(manifest)).toEqual({
      "api-app": {
        imageTag: "1.0.0",
        customValues: false,
        imageDigest: DIGEST_A,
      },
      "web-app": { imageTag: "2.0.0", customValues: false },
    });
  });

  it("takes the digest of a promoted Version from the input stream of the Branch when the verified stream of the previous Environment has none", async () => {
    addDemo({ applicationsToPromote: ["api-app"] });
    addBranch("api-app", [
      { name: "1.0.0", digest: DIGEST_A },
      { name: "1.1.0", digest: DIGEST_B },
    ]);
    cluster.add(
      codebaseImageStreamObject({
        name: "demo-dev-api-app-verified",
        project: "api-app",
        tags: [{ name: "1.0.0" }, { name: "1.1.0", digest: DIGEST_C }],
      })
    );

    const first = await dryRun(
      {
        versions: [
          { project: "api-app", version: "1.0.0", customValues: false },
        ],
      },
      "demo",
      "qa"
    );
    const second = await dryRun(
      {
        versions: [
          { project: "api-app", version: "1.1.0", customValues: false },
        ],
      },
      "demo",
      "qa"
    );

    expect(payloadOf(first)).toEqual({
      "api-app": {
        imageTag: "1.0.0",
        customValues: false,
        imageDigest: DIGEST_A,
      },
    });
    expect(payloadOf(second)).toEqual({
      "api-app": {
        imageTag: "1.1.0",
        customValues: false,
        imageDigest: DIGEST_C,
      },
    });
  });

  it.each([
    ["an Application with several sources", { sources: SEVERAL_SOURCES }, true],
    ["an Application with one source", {}, false],
    ["no Application", null, false],
  ] as const)(
    "takes the custom values flag of the projects read for an omitted flag: %s",
    async (_, application, customValues) => {
      addDemo();
      addBranch("api-app", tags("1.0.0"));
      if (application) {
        cluster.add(
          argoApplicationObject({
            deployment: "demo",
            environment: "dev",
            project: "api-app",
            ...(application as object),
          })
        );
      }

      const manifest = await dryRun(ONE_VERSION);

      expect(payloadOf(manifest)).toEqual({
        "api-app": { imageTag: "1.0.0", customValues },
      });
    }
  );

  it("keeps the custom values flag of the request over the Application, and reads no Application when each item has the flag", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    cluster.add(
      argoApplicationObject({
        deployment: "demo",
        environment: "dev",
        project: "api-app",
        sources: SEVERAL_SOURCES,
      })
    );

    const manifest = await dryRun({
      versions: [{ project: "api-app", version: "1.0.0", customValues: false }],
    });

    expect(payloadOf(manifest)).toEqual({
      "api-app": { imageTag: "1.0.0", customValues: false },
    });
    expect(
      k8s.listResource.mock.calls.filter(
        ([config]) => config.kind === "Application"
      )
    ).toEqual([]);
  });
});

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: create", () => {
  it("creates the run with the token of the Caller and answers 201 with the PipelineRun object, its versions and autoDeploy false", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));

    const response = await deploy({
      versions: [{ project: "api-app", version: "1.0.0", customValues: true }],
    });

    expect(response.statusCode, response.body).toBe(201);
    const body = response.json() as {
      kind: string;
      pipelineRun: Record<string, unknown>;
    };
    expect(body.kind).toBe("created");
    const [created] = cluster.objectsOf("PipelineRun") as unknown as Manifest[];
    expect(body.pipelineRun).toMatchObject({
      name: created.metadata.name,
      namespace: "edp",
      type: "deploy",
      autoDeploy: false,
      versions: [{ project: "api-app", version: "1.0.0", customValues: true }],
    });
    expect(created.metadata.name).toMatch(/^deploy-demo-dev-[0-9a-f]{4}$/);
    expect(k8s.checkSelfSubjectAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "create",
        resource: "pipelineruns",
        namespace: "edp",
      })
    );
  });

  it("builds a new name and creates the run when the name of the builder is in use", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    k8s.createResource.mockImplementationOnce(
      async (
        _config: unknown,
        _namespace: string,
        body: { metadata: { name: string } }
      ) => {
        throw k8sApiError(
          409,
          JSON.stringify({
            kind: "Status",
            apiVersion: "v1",
            status: "Failure",
            message: `pipelineruns.tekton.dev "${body.metadata.name}" already exists`,
            reason: "AlreadyExists",
            code: 409,
          })
        );
      }
    );

    const response = await deploy(ONE_VERSION);

    expect(response.statusCode, response.body).toBe(201);
    const names = k8s.createResource.mock.calls.map(
      ([, , body]) => (body as Manifest).metadata.name
    );
    expect(names).toHaveLength(2);
    expect(names[1]).not.toBe(names[0]);
    for (const name of names)
      expect(name).toMatch(/^deploy-demo-dev-[0-9a-f]{4}$/);
    expect(
      (response.json() as { pipelineRun: { name: string } }).pipelineRun.name
    ).toBe(names[1]);
  });

  it("gives the 409 of Kubernetes after three names in use, and creates no run", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    k8s.createResource.mockImplementation(async () => {
      throw k8sApiError(
        409,
        JSON.stringify({
          kind: "Status",
          status: "Failure",
          reason: "AlreadyExists",
          code: 409,
        })
      );
    });

    const response = await deploy(ONE_VERSION);

    expect(response.statusCode).toBe(409);
    expect(k8s.createResource).toHaveBeenCalledTimes(3);
    expect(cluster.objectsOf("PipelineRun")).toEqual([]);
  });

  it("creates the run in the namespace of the request, where the Deployment is", async () => {
    cluster.add(
      cdPipelineObject({
        name: "demo",
        namespace: "team-b",
        applications: ["api-app"],
      }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        namespace: "team-b",
      }),
      deployTriggerTemplateObject({ name: "deploy", namespace: "team-b" }),
      codebaseImageStreamObject({
        name: "api-app-main",
        project: "api-app",
        namespace: "team-b",
        tags: tags("1.0.0"),
      })
    );

    const response = await deploy({ ...ONE_VERSION, namespace: "team-b" });

    expect(response.statusCode, response.body).toBe(201);
    expect(
      k8s.createResource.mock.calls.map(([config, namespace]) => [
        config.kind,
        namespace,
      ])
    ).toEqual([["PipelineRun", "team-b"]]);
  });
});

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: a run in progress", () => {
  it.each(["deploy", "clean"])(
    "gives 409 deploy_in_progress and names the run when a %s run of the Environment has no completion time, also a queued one",
    async (type) => {
      addDemo();
      addBranch("api-app", tags("1.0.0"));
      cluster.add(
        pipelineRunObject(
          running(`${type}-demo-dev-abcd`, type, {
            condition: {
              type: "Succeeded",
              status: "Unknown",
              reason: "PipelineRunPending",
            },
            startTime: undefined,
          })
        )
      );

      expectError(await deploy(ONE_VERSION), 409, {
        code: "CONFLICT",
        reason: "deploy_in_progress",
        message:
          `A Deploy run or a Clean run of this Environment is in progress: the PipelineRun ${type}-demo-dev-abcd in the namespace edp. ` +
          "Call again after this PipelineRun ends.",
      });
      expect(k8s.createResource).not.toHaveBeenCalled();
    }
  );

  it.each([
    [
      "an ended Deploy run",
      running("deploy-demo-dev-old1", "deploy", {
        completionTime: "2026-12-10T10:05:00Z",
      }),
    ],
    [
      "a Deploy run of another Environment",
      running("deploy-demo-qa-abcd", "deploy", {
        labels: {
          "app.edp.epam.com/cdpipeline": "demo",
          "app.edp.epam.com/cdstage": "demo-qa",
          "app.edp.epam.com/pipelinetype": "deploy",
        },
      }),
    ],
    [
      "a run of another type with the labels of the Environment",
      running("autotests-demo-dev-abcd", "autotests"),
    ],
  ])("creates the run beside %s", async (_, run) => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    cluster.add(pipelineRunObject(run));

    const response = await deploy(ONE_VERSION);

    expect(response.statusCode, response.body).toBe(201);
  });

  it("lists the runs with the labels that the run carries, for an Environment whose resource name is not the joined name", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", applications: ["api-app"] }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        resourceName: "demo-development",
      }),
      deployTriggerTemplateObject({ name: "deploy" })
    );
    addBranch("api-app", tags("1.0.0"));

    await deploy(ONE_VERSION);

    expect(
      k8s.listResource.mock.calls
        .filter(([config]) => config.kind === "PipelineRun")
        .map(([, namespace, selector]) => [namespace, selector])
    ).toEqual([
      [
        "edp",
        "app.edp.epam.com/cdpipeline=demo,app.edp.epam.com/cdstage=demo-development",
      ],
    ]);
  });

  it("answers a dry run with the manifest while a Deploy run is in progress, and lists no run", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    cluster.add(pipelineRunObject(running("deploy-demo-dev-abcd", "deploy")));

    await dryRun(ONE_VERSION);

    expect(
      k8s.listResource.mock.calls.filter(
        ([config]) => config.kind === "PipelineRun"
      )
    ).toEqual([]);
  });

  it("gives 403 permission_denied with the verb list for a Caller who cannot list PipelineRuns", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    cluster.forbiddenKinds.add("PipelineRun");

    expectError(await deploy(ONE_VERSION), 403, {
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list PipelineRuns in the namespace edp. ${PERMISSION_ADVICE}`,
    });
  });
});

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: access", () => {
  it("gives 403 permission_denied for the create of PipelineRuns before any read, also for a Deployment that does not exist", async () => {
    cluster.createDenied.add("pipelineruns");

    for (const deployment of ["demo", "ghost"]) {
      expectError(await deploy(ONE_VERSION, deployment), 403, {
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to create PipelineRuns in the namespace edp. ${PERMISSION_ADVICE}`,
      });
    }
    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(k8s.listResource).not.toHaveBeenCalled();
  });

  it("skips the create check on a dry run", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    cluster.createDenied.add("pipelineruns");

    await dryRun(ONE_VERSION);

    expect(k8s.checkSelfSubjectAccess).not.toHaveBeenCalled();
  });

  it.each([
    ["CDPipeline", "get", "Deployments"],
    ["Stage", "list", "Environments"],
    ["TriggerTemplate", "get", "TriggerTemplates"],
    ["CodebaseImageStream", "get", "Versions"],
    ["Application", "list", "Applications"],
  ])(
    "gives 403 permission_denied for the kind %s to a Caller who cannot read it",
    async (kind, verb, resource) => {
      addDemo();
      addBranch("api-app", tags("1.0.0"));
      cluster.forbiddenKinds.add(kind);

      expectError(await deploy({ ...ONE_VERSION, dryRun: true }), 403, {
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to ${verb} ${resource} in the namespace edp. ${PERMISSION_ADVICE}`,
      });
    }
  );

  it("gives 401 unauthenticated to a request with no session and no token", async () => {
    await app.close();
    ({ app, logLines } = await createRestTestApp("warn", null));

    const response = await deploy(ONE_VERSION);

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "unauthenticated"
    );
  });
});

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: the Deployment, the Environment and the TriggerTemplate", () => {
  it("gives 404 deployment_not_found", async () => {
    expectError(await deploy(ONE_VERSION), 404, {
      code: "NOT_FOUND",
      reason: "deployment_not_found",
      message: "The namespace edp has no Deployment demo.",
    });
  });

  it("gives 404 environment_not_found", async () => {
    addDemo();

    expectError(await deploy(ONE_VERSION, "demo", "uat"), 404, {
      code: "NOT_FOUND",
      reason: "environment_not_found",
      message: "The Deployment demo has no Environment uat.",
    });
  });

  it("gives 409 deploy_template_not_found that names the TriggerTemplate when the Environment names a TriggerTemplate that does not exist", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", applications: ["api-app"] }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        triggerTemplate: "deploy-custom",
      }),
      deployTriggerTemplateObject({ name: "deploy" })
    );

    const response = await deploy(ONE_VERSION);

    expectError(response, 409, {
      code: "CONFLICT",
      reason: "deploy_template_not_found",
      message:
        "The Environment dev of the Deployment demo names the TriggerTemplate deploy-custom, " +
        "and the namespace edp has no TriggerTemplate with this name. " +
        "A platform administrator adds the TriggerTemplate or corrects the Environment.",
    });
    expect(logLineOf(logLines, response, "does not exist")).toBeDefined();
  });

  it.each(["", "../secrets/token"])(
    "gives 409 deploy_template_not_found, and reads no TriggerTemplate, for the TriggerTemplate reference %o",
    async (triggerTemplate) => {
      cluster.add(
        cdPipelineObject({ name: "demo", applications: ["api-app"] }),
        stageObject({
          deployment: "demo",
          environment: "dev",
          order: 0,
          triggerTemplate,
        })
      );

      expectError(await deploy(ONE_VERSION), 409, {
        code: "CONFLICT",
        reason: "deploy_template_not_found",
        message:
          "The TriggerTemplate reference of the Environment dev of the Deployment demo is not a Kubernetes name. " +
          "A platform administrator corrects the Environment.",
      });
      expect(
        k8s.getResource.mock.calls.filter(
          ([config]) => config.kind === "TriggerTemplate"
        )
      ).toEqual([]);
    }
  );

  it.each([
    ["no metadata", { kind: "PipelineRun", spec: { params: [] } }],
    ["no spec", { kind: "PipelineRun", metadata: { labels: {} } }],
    ["an empty object", {}],
  ])(
    "gives 409 deploy_template_misconfigured for a resource template with %s",
    async (_, resourceTemplate) => {
      cluster.add(
        cdPipelineObject({ name: "demo", applications: ["api-app"] }),
        stageObject({ deployment: "demo", environment: "dev", order: 0 }),
        deployTriggerTemplateObject({ name: "deploy", resourceTemplate })
      );
      addBranch("api-app", tags("1.0.0"));

      expectError(await deploy({ ...ONE_VERSION, dryRun: true }), 409, {
        code: "CONFLICT",
        reason: "deploy_template_misconfigured",
        message:
          "The deploy TriggerTemplate deploy has no resource template with metadata and spec. " +
          "A platform administrator corrects the TriggerTemplate.",
      });
    }
  );

  it("gives 409 deploy_template_misconfigured for a TriggerTemplate with no resource template", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", applications: ["api-app"] }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 }),
      deployTriggerTemplateObject({ name: "deploy", resourceTemplate: false })
    );

    expectError(await deploy(ONE_VERSION), 409, {
      code: "CONFLICT",
      reason: "deploy_template_misconfigured",
      message:
        "The deploy TriggerTemplate deploy has no resource template with metadata and spec. " +
        "A platform administrator corrects the TriggerTemplate.",
    });
  });
});

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: Projects and Versions", () => {
  it("gives 400 project_not_in_deployment that names each Project outside the Deployment, before a missing Project", async () => {
    addDemo({ applications: ["api-app", "web-app"] });

    expectError(
      await deploy({
        versions: [
          { project: "zeta-app", version: "1.0.0" },
          { project: "api-app", version: "1.0.0" },
          { project: "beta-app", version: "1.0.0" },
        ],
      }),
      400,
      {
        code: "BAD_REQUEST",
        reason: "project_not_in_deployment",
        message:
          "The Deployment demo does not deploy the Projects beta-app, zeta-app. " +
          "Give one item in `versions` for each Project of the Deployment, and no other item.",
      }
    );
  });

  it("gives 400 project_version_missing that names each Project with no item", async () => {
    addDemo({ applications: ["web-app", "api-app", "db-app"] });

    expectError(
      await deploy({ versions: [{ project: "web-app", version: "1.0.0" }] }),
      400,
      {
        code: "BAD_REQUEST",
        reason: "project_version_missing",
        message:
          "The request has no Version for the Projects api-app, db-app of the Deployment demo. " +
          "Give one item in `versions` for each Project of the Deployment.",
      }
    );
  });

  it("names one Project in the singular", async () => {
    addDemo({ applications: ["api-app", "web-app"] });

    const response = await deploy(ONE_VERSION);

    expect((response.json() as RestErrorBody).error.message).toBe(
      "The request has no Version for the Project web-app of the Deployment demo. " +
        "Give one item in `versions` for each Project of the Deployment."
    );
  });

  it("gives 400 version_not_found that names the Project, the tag and the Branch of the Version source", async () => {
    addDemo();
    cluster.remove("CDPipeline", "demo");
    cluster.add(
      cdPipelineObject({
        name: "demo",
        applications: ["api-app"],
        inputDockerStreams: ["api-app-release-1.0"],
      }),
      codebaseBranchObject({
        name: "api-app-release-1-0",
        project: "api-app",
        branch: "release/1.0",
      }),
      codebaseImageStreamObject({
        name: "api-app-release-1-0",
        project: "api-app",
        branchResource: "api-app-release-1-0",
        tags: tags("1.0.0", "1.1.0"),
      })
    );

    expectError(
      await deploy({ versions: [{ project: "api-app", version: "1.2.0" }] }),
      400,
      {
        code: "BAD_REQUEST",
        reason: "version_not_found",
        message:
          "The Project api-app has no Version 1.2.0 in this Environment: the Version source is the Branch release/1.0. " +
          "The projects read of the Environment gives the Version source and the Latest version.",
      }
    );
  });

  it("gives 400 version_not_found that names the previous Environment for a promoted Project, also for a tag of the Branch", async () => {
    addDemo({ applicationsToPromote: ["api-app"] });
    addBranch("api-app", tags("1.0.0", "2.0.0"));
    cluster.add(
      codebaseImageStreamObject({
        name: "demo-dev-api-app-verified",
        project: "api-app",
        tags: tags("1.0.0"),
      })
    );

    expectError(
      await deploy(
        { versions: [{ project: "api-app", version: "2.0.0" }] },
        "demo",
        "qa"
      ),
      400,
      {
        code: "BAD_REQUEST",
        reason: "version_not_found",
        message:
          "The Project api-app has no Version 2.0.0 in this Environment: the Version source is the Environment dev. " +
          "The projects read of the Environment gives the Version source and the Latest version.",
      }
    );
  });

  it("gives 400 version_not_found for a Project with no source stream", async () => {
    addDemo();

    expectError(await deploy(ONE_VERSION), 400, {
      code: "BAD_REQUEST",
      reason: "version_not_found",
      message:
        "The Project api-app has no Version 1.0.0 in this Environment: the Version source of the Project is not known. " +
        "The projects read of the Environment gives the Version source and the Latest version.",
    });
  });

  it("accepts a Version of a source stream with no Branch label", async () => {
    addDemo();
    cluster.add(
      codebaseImageStreamObject({
        name: "api-app-main",
        project: "api-app",
        tags: tags("1.0.0"),
      })
    );

    await dryRun(ONE_VERSION);
  });

  it("checks the Versions before the run in progress", async () => {
    addDemo();
    addBranch("api-app", tags("1.0.0"));
    cluster.add(pipelineRunObject(running("deploy-demo-dev-abcd", "deploy")));

    const response = await deploy({
      versions: [{ project: "api-app", version: "9.9.9" }],
    });

    expect((response.json() as RestErrorBody).error.reason).toBe(
      "version_not_found"
    );
  });
});

describe("POST /rest/v1/deployments/:deployment/environments/:environment/deploys: input", () => {
  it.each([
    [{}, "`versions` is required."],
    [{ versions: [] }, "`versions` must have 1 or more items."],
    [
      {
        versions: [
          { project: "api-app", version: "1.0.0" },
          { project: "api-app", version: "1.1.0" },
        ],
      },
      "`versions.1.project` names a Project that an earlier item names.",
    ],
    [
      { versions: [{ project: "api-app", version: "1.0.0:x" }] },
      "`versions.0.version` has a format that is not valid.",
    ],
    [
      { versions: [{ project: "api-app", version: "v".repeat(129) }] },
      "`versions.0.version` must have 128 or fewer characters.",
    ],
    [
      { versions: [{ project: "Api_App", version: "1.0.0" }] },
      "`versions.0.project` has a format that is not valid.",
    ],
    [
      {
        versions: [
          { project: "api-app", version: "1.0.0", imageDigest: DIGEST_A },
        ],
      },
      "`versions.0.imageDigest` is not a known field.",
    ],
    [
      { ...ONE_VERSION, customValues: true },
      "`customValues` is not a known field.",
    ],
    [{ ...ONE_VERSION, dryRun: "yes" }, "`dryRun` must be a boolean."],
  ] as [Record<string, unknown>, string][])(
    "refuses %o with invalid_input",
    async (body, rule) => {
      expectInvalidInput(await deploy(body), `The input is not valid. ${rule}`);
      expect(k8s.getResource).not.toHaveBeenCalled();
    }
  );

  it("refuses a Deployment name that is not a Kubernetes name", async () => {
    expectInvalidInput(
      await deploy(ONE_VERSION, "Demo_App"),
      "The input is not valid. `deployment` has a format that is not valid."
    );
  });
});
