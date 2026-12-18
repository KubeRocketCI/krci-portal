import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  argoApplicationObject,
  cdPipelineObject,
  codebaseBranchObject,
  codebaseImageStreamObject,
  FakeResources,
  quickLinkObject,
  stageObject,
  type ImageStreamTagFixture,
} from "./__fixtures__/k8sResources.js";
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

function read(
  deployment: string,
  environment: string,
  query: Record<string, string> = {}
) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/deployments/${deployment}/environments/${environment}/projects`,
    query,
  });
}

interface Row {
  project: string;
  [field: string]: unknown;
}

interface Body {
  items: Row[];
}

async function rows(
  deployment: string,
  environment: string,
  query: Record<string, string> = {}
): Promise<Row[]> {
  const response = await read(deployment, environment, query);
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as Body).items;
}

async function rowOf(
  project: string,
  deployment = "demo",
  environment = "dev"
): Promise<Row> {
  const found = (await rows(deployment, environment)).find(
    (row) => row.project === project
  );
  expect(found, `row of ${project}`).toBeDefined();
  return found!;
}

const DIGEST = `sha256:${"a".repeat(64)}`;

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
    inputDockerStreams?: string[];
  } = {}
) {
  cluster.add(
    cdPipelineObject({
      name: "demo",
      applications: options.applications ?? ["api-app"],
      applicationsToPromote: options.applicationsToPromote ?? [],
      inputDockerStreams: options.inputDockerStreams,
    }),
    stageObject({ deployment: "demo", environment: "dev", order: 0 }),
    stageObject({ deployment: "demo", environment: "qa", order: 1 })
  );
}

function addBranch(
  project: string,
  branch: string,
  resource: string,
  streamTags: ImageStreamTagFixture[] = []
) {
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

function addVerified(
  environment: string,
  project: string,
  streamTags: ImageStreamTagFixture[] | null
) {
  cluster.add(
    codebaseImageStreamObject({
      name: `demo-${environment}-${project}-verified`,
      project,
      tags: streamTags,
    })
  );
}

function addApplication(
  project: string,
  options: Partial<Parameters<typeof argoApplicationObject>[0]> = {}
) {
  cluster.add(
    argoApplicationObject({
      deployment: "demo",
      environment: "dev",
      project,
      ...options,
    })
  );
}

describe("GET /rest/v1/deployments/:deployment/environments/:environment/projects: rows", () => {
  it("gives one row for each Project of the Deployment, one time each, by name in code unit order, with the fields of the contract", async () => {
    addDemo({
      applications: ["app-2", "web-app", "app-10", "api-app", "web-app"],
    });
    addApplication("web-app");
    addApplication("api-app");
    addApplication("stray-app");

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(200);
    const body = response.json() as Body;
    expect(Object.keys(body)).toEqual(["items"]);
    expect(body.items.map((row) => row.project)).toEqual([
      "api-app",
      "app-10",
      "app-2",
      "web-app",
    ]);
  });

  it("gives the row of a deployed Project with each field", async () => {
    addDemo();
    addBranch("api-app", "main", "api-app-main", tags("1.3.0", "1.4.2"));
    addVerified("dev", "api-app", tags("1.3.0"));
    cluster.add(quickLinkObject({ name: "argocd", url: "https://argo.test" }));
    addApplication("api-app", {
      tag: "1.4.2",
      health: "Progressing",
      sync: "OutOfSync",
      operationState: {
        phase: "Running",
        message: "waiting for healthy state",
        startedAt: "2026-12-12T08:00:00Z",
      },
      conditions: [
        {
          type: "ComparisonError",
          message: "chart not found",
          lastTransitionTime: "2026-12-12T08:01:00Z",
        },
      ],
      externalUrls: ["https://api.dev.example.com"],
      images: [`registry.example.com/edp/api-app:1.4.2@${DIGEST}`],
    });

    expect(await rowOf("api-app")).toEqual({
      project: "api-app",
      deployed: true,
      deployedVersion: "1.4.2",
      health: "Progressing",
      sync: "OutOfSync",
      customValues: false,
      imageDigest: DIGEST,
      versionSource: { branch: "main" },
      latestVersion: "1.4.2",
      stableVersion: "1.3.0",
      operation: {
        phase: "Running",
        message: "waiting for healthy state",
        startedAt: "2026-12-12T08:00:00Z",
        finishedAt: null,
      },
      conditions: [
        {
          type: "ComparisonError",
          message: "chart not found",
          lastTransitionTime: "2026-12-12T08:01:00Z",
        },
      ],
      ingressUrls: ["https://api.dev.example.com"],
      argocdUrl: expect.any(String),
      deployedAt: null,
    });
  });

  it("gives the row of a Project with no Application as not deployed, with no version, health, sync, digest, operation, links and time", async () => {
    addDemo();
    addBranch("api-app", "main", "api-app-main");
    cluster.add(quickLinkObject({ name: "argocd", url: "https://argo.test" }));

    expect(await rowOf("api-app")).toEqual({
      project: "api-app",
      deployed: false,
      deployedVersion: null,
      health: null,
      sync: null,
      customValues: false,
      imageDigest: null,
      versionSource: { branch: "main" },
      latestVersion: null,
      stableVersion: null,
      operation: null,
      conditions: [],
      ingressUrls: [],
      argocdUrl: null,
      deployedAt: null,
    });
    expect(
      k8s.getResource.mock.calls.filter(
        ([config]) => config.kind === "QuickLink"
      )
    ).toEqual([]);
  });

  it("gives deployedAt as the finish time of the last operation", async () => {
    addDemo();
    addApplication("api-app");

    expect(await rowOf("api-app")).toMatchObject({
      deployedAt: "2026-12-12T08:00:21Z",
      operation: {
        phase: "Succeeded",
        message: "successfully synced (all tasks run)",
        startedAt: "2026-12-12T08:00:00Z",
        finishedAt: "2026-12-12T08:00:21Z",
      },
    });
  });

  it("gives the operation with a null for each field that Argo CD does not write", async () => {
    addDemo();
    addApplication("api-app", {
      operationState: { phase: "Failed", message: "boom" },
    });

    expect(await rowOf("api-app")).toMatchObject({
      operation: {
        phase: "Failed",
        message: "boom",
        startedAt: null,
        finishedAt: null,
      },
      deployedAt: null,
    });
  });

  it.each([
    ["no operation state", null],
    ["an empty operation state", {}],
  ])(
    "gives a null operation and a null deployedAt for %s",
    async (_, operationState) => {
      addDemo();
      addApplication("api-app", { operationState });

      expect(await rowOf("api-app")).toMatchObject({
        operation: null,
        deployedAt: null,
      });
    }
  );

  it.each(["Healthy", "Progressing", "Degraded", "Suspended", "Missing"])(
    "gives the health %s as Argo CD writes it",
    async (health) => {
      addDemo();
      addApplication("api-app", { health });

      expect((await rowOf("api-app")).health).toBe(health);
    }
  );

  it.each(["Synced", "OutOfSync", "Unknown"])(
    "gives the sync %s as Argo CD writes it",
    async (sync) => {
      addDemo();
      addApplication("api-app", { sync });

      expect((await rowOf("api-app")).sync).toBe(sync);
    }
  );

  it("gives a null health and a null sync for an Application that reports none", async () => {
    addDemo();
    addApplication("api-app", { health: null, sync: null });

    expect(await rowOf("api-app")).toMatchObject({
      deployed: true,
      health: null,
      sync: null,
    });
  });

  it("gives the conditions with the three fields, and skips an entry that is not an object", async () => {
    addDemo();
    addApplication("api-app", {
      conditions: [
        "broken",
        { type: "SyncError", message: "sync failed" },
        { type: "ComparisonError", message: "x", lastTransitionTime: "t" },
      ],
    });

    expect((await rowOf("api-app")).conditions).toEqual([
      { type: "SyncError", message: "sync failed", lastTransitionTime: null },
      { type: "ComparisonError", message: "x", lastTransitionTime: "t" },
    ]);
  });

  it("gives the URLs of Argo CD that are text, and no other", async () => {
    addDemo();
    addApplication("api-app", {
      externalUrls: ["https://a.example.com", 7 as unknown as string],
    });

    expect((await rowOf("api-app")).ingressUrls).toEqual([
      "https://a.example.com",
    ]);
  });

  it.each([
    [
      "an image of the repository of the Application",
      [
        `registry.example.com/edp/other:9.9.9@sha256:${"b".repeat(64)}`,
        `registry.example.com/edp/api-app:1.0.0@${DIGEST}`,
      ],
      DIGEST,
    ],
    [
      "an image with no digest",
      ["registry.example.com/edp/api-app:1.0.0"],
      null,
    ],
    [
      "images of other repositories only",
      [`registry.example.com/edp/api-app-extra:1.0.0@${DIGEST}`],
      null,
    ],
  ] as const)("gives the digest from %s", async (_, images, digest) => {
    addDemo();
    addApplication("api-app", { images: [...images] });

    expect((await rowOf("api-app")).imageDigest).toBe(digest);
  });
});

describe("GET /rest/v1/deployments/:deployment/environments/:environment/projects: Deployed version", () => {
  it("gives the tag of the Application before the target revision", async () => {
    addDemo();
    addApplication("api-app", { tag: "1.4.2", targetRevision: "release/1.0" });

    expect(await rowOf("api-app")).toMatchObject({
      deployed: true,
      deployedVersion: "1.4.2",
    });
  });

  it.each([
    ["refs/tags/v2.3.0", "v2.3.0"],
    ["release/2.1", "2.1"],
    ["3.0.0", "3.0.0"],
  ])(
    "gives the last path segment of the target revision %s when no source has the tag",
    async (targetRevision, version) => {
      addDemo();
      addApplication("api-app", { tag: null, targetRevision });

      expect(await rowOf("api-app")).toMatchObject({
        deployed: true,
        deployedVersion: version,
      });
    }
  );

  it("skips an empty tag and takes the target revision", async () => {
    addDemo();
    addApplication("api-app", { tag: "", targetRevision: "release/1.2.3" });

    expect((await rowOf("api-app")).deployedVersion).toBe("1.2.3");
  });

  it.each([
    ["the tag NaN", { tag: "NaN" }],
    [
      "the target revision build/NaN with no tag",
      { tag: null, targetRevision: "build/NaN" },
    ],
    ["no tag and no target revision", { tag: null, targetRevision: "" }],
  ])("gives not deployed, with no version, for %s", async (_, application) => {
    addDemo();
    addApplication("api-app", { ...application, health: "Missing" });

    expect(await rowOf("api-app")).toMatchObject({
      deployed: false,
      deployedVersion: null,
      health: "Missing",
    });
  });

  it("gives an Application with no spec and no status as not deployed, with no health, sync and operation", async () => {
    addDemo();
    cluster.add({
      apiVersion: "argoproj.io/v1alpha1",
      kind: "Application",
      metadata: {
        name: "demo-dev-api-app",
        namespace: "edp",
        labels: {
          "app.edp.epam.com/app-name": "api-app",
          "app.edp.epam.com/pipeline": "demo",
          "app.edp.epam.com/stage": "dev",
        },
      },
    });

    expect(await rowOf("api-app")).toMatchObject({
      deployed: false,
      deployedVersion: null,
      health: null,
      sync: null,
      operation: null,
      conditions: [],
      ingressUrls: [],
      imageDigest: null,
      deployedAt: null,
    });
  });

  it("gives the version of an Application just after create, with a tag and no status", async () => {
    addDemo();
    addApplication("api-app", { tag: "1.4.2", status: null });

    expect(await rowOf("api-app")).toMatchObject({
      deployed: true,
      deployedVersion: "1.4.2",
      health: null,
      sync: null,
      operation: null,
    });
  });

  it("takes the tag from any of several sources, and sets the custom values flag", async () => {
    addDemo();
    addApplication("api-app", {
      sources: [
        {
          repoURL: "https://git.example.com/team/values.git",
          targetRevision: "main",
          ref: "values",
        },
        {
          repoURL: "https://git.example.com/team/api-app.git",
          path: "deploy-templates",
          targetRevision: "main-20261210-101500",
          helm: {
            valueFiles: ["$values/dev/api-app.yaml"],
            parameters: [
              { name: "image.repository", value: "registry.example.com/api" },
              { name: "image.tag", value: "3.1.0" },
            ],
          },
        },
      ],
    });

    expect(await rowOf("api-app")).toMatchObject({
      deployed: true,
      deployedVersion: "3.1.0",
      customValues: true,
    });
  });

  it("takes the target revision of the first source when no source has the tag", async () => {
    addDemo();
    addApplication("api-app", {
      sources: [
        {
          repoURL: "https://git.example.com/a.git",
          targetRevision: "release/4.0",
        },
        { repoURL: "https://git.example.com/b.git", targetRevision: "main" },
      ],
    });

    expect((await rowOf("api-app")).deployedVersion).toBe("4.0");
  });

  it.each([
    ["no `sources` field", undefined],
    ["`sources: null` beside `source`", null],
    [
      "one entry in `sources`",
      [
        {
          repoURL: "https://git.example.com/team/api-app.git",
          targetRevision: "main",
          helm: { parameters: [{ name: "image.tag", value: "4.0.0" }] },
        },
      ],
    ],
  ] as const)(
    "gives the custom values flag false for an Application with %s",
    async (_, sources) => {
      addDemo();
      addApplication("api-app", {
        sources: sources === undefined ? undefined : (sources as never),
      });

      expect((await rowOf("api-app")).customValues).toBe(false);
    }
  );
});

describe("GET /rest/v1/deployments/:deployment/environments/:environment/projects: Applications", () => {
  it("selects the Applications by the labels of the Deployment and the Environment, and matches the Project by the label app-name, not by the resource name", async () => {
    addDemo({ applications: ["api-app", "web-app"] });
    addApplication("api-app", {
      resourceName: "renamed-by-hand",
      tag: "1.0.0",
    });
    addApplication("web-app", { environment: "qa", tag: "2.0.0" });
    addApplication("web-app", { deployment: "billing", tag: "3.0.0" });
    addApplication("web-app", { namespace: "team-b", tag: "4.0.0" });

    const result = await rows("demo", "dev");

    expect(
      result.map(({ project, deployed, deployedVersion }) => ({
        project,
        deployed,
        deployedVersion,
      }))
    ).toEqual([
      { project: "api-app", deployed: true, deployedVersion: "1.0.0" },
      { project: "web-app", deployed: false, deployedVersion: null },
    ]);
    expect(
      k8s.listResource.mock.calls
        .filter(([config]) => config.kind === "Application")
        .map(([, namespace, selector]) => [namespace, selector])
    ).toEqual([
      ["edp", "app.edp.epam.com/pipeline=demo,app.edp.epam.com/stage=dev"],
    ]);
  });

  it("gives the first Application by name for a Project with two Applications", async () => {
    addDemo();
    addApplication("api-app", { resourceName: "b-copy", tag: "2.0.0" });
    addApplication("api-app", { resourceName: "a-copy", tag: "1.0.0" });

    expect((await rowOf("api-app")).deployedVersion).toBe("1.0.0");
  });

  it("gives an empty list for a Deployment with no Project", async () => {
    addDemo({ applications: [] });

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [] });
  });

  it("answers for an Environment on another cluster with the Applications of the Portal cluster, and reads nothing in its target namespace", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", applications: ["api-app"] }),
      stageObject({
        deployment: "demo",
        environment: "prod",
        order: 0,
        cluster: "prod-eu",
        targetNamespace: "shop-prod",
      })
    );
    addApplication("api-app", { environment: "prod", tag: "1.7.0" });

    expect(await rowOf("api-app", "demo", "prod")).toMatchObject({
      deployed: true,
      deployedVersion: "1.7.0",
      health: "Healthy",
      sync: "Synced",
    });
    const namespaces = [
      ...k8s.getResource.mock.calls.map(([, , namespace]) => namespace),
      ...k8s.listResource.mock.calls.map(([, namespace]) => namespace),
    ];
    expect(new Set(namespaces)).toEqual(new Set(["edp"]));
  });

  it("reads the Applications of an Environment whose name is not a DNS label", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", applications: ["api-app"] }),
      stageObject({
        deployment: "demo",
        environment: "QA_Europe",
        order: 0,
        resourceName: "demo-qa-europe",
      })
    );
    addApplication("api-app", { environment: "QA_Europe", tag: "1.8.0" });

    expect(await rowOf("api-app", "demo", "QA_Europe")).toMatchObject({
      deployed: true,
      deployedVersion: "1.8.0",
    });
  });

  it.each(["QA Europe", "a".repeat(64), "a".repeat(253)])(
    "gives not deployed, with no read of the Applications, for the Environment name %s that no label can hold",
    async (environment) => {
      cluster.add(
        cdPipelineObject({ name: "demo", applications: ["api-app"] }),
        stageObject({
          deployment: "demo",
          environment,
          order: 0,
          resourceName: "demo-env",
        })
      );

      expect(
        await rowOf("api-app", "demo", encodeURIComponent(environment))
      ).toMatchObject({ deployed: false, deployedVersion: null });
      expect(
        k8s.listResource.mock.calls.filter(
          ([config]) => config.kind === "Application"
        )
      ).toEqual([]);
    }
  );

  it("reads the Deployment and the Applications in the namespace of the query", async () => {
    addDemo();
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
      })
    );
    addApplication("api-app", { namespace: "team-b", tag: "9.9.9" });

    const result = await rows("demo", "dev", { namespace: "team-b" });

    expect(result.map((row) => row.deployedVersion)).toEqual(["9.9.9"]);
  });
});

describe("GET /rest/v1/deployments/:deployment/environments/:environment/projects: Version source, Latest version and Stable version", () => {
  it("gives the Git branch name of the input stream as the Version source, and the last tag of that stream as the Latest version", async () => {
    addDemo({
      applications: ["api-app", "web-app"],
      inputDockerStreams: ["api-app-main", "web-app-release-2-0"],
    });
    addBranch("api-app", "main", "api-app-main", tags("1.0.0", "1.1.0"));
    addBranch(
      "web-app",
      "release/2.0",
      "web-app-release-2-0",
      tags("2.0.0", "2.0.1")
    );

    const result = await rows("demo", "dev");

    expect(
      result.map(({ project, versionSource, latestVersion }) => ({
        project,
        versionSource,
        latestVersion,
      }))
    ).toEqual([
      {
        project: "api-app",
        versionSource: { branch: "main" },
        latestVersion: "1.1.0",
      },
      {
        project: "web-app",
        versionSource: { branch: "release/2.0" },
        latestVersion: "2.0.1",
      },
    ]);
  });

  it("gives the last tag of the stream, as the Portal page does, not the greatest name and not the greatest created time", async () => {
    addDemo();
    addBranch("api-app", "main", "api-app-main", [
      { name: "1.0.0", created: "2026-12-10T12:00:00Z" },
      { name: "9.0.0", created: "2026-12-10T09:00:00Z" },
      { name: "5.0.0", created: "2026-12-10T10:00:00Z" },
    ]);
    addVerified("dev", "api-app", [
      { name: "7.0.0", created: "2026-12-10T12:00:00Z" },
      { name: "2.0.0", created: "2026-12-10T08:00:00Z" },
    ]);

    expect(await rowOf("api-app")).toMatchObject({
      latestVersion: "5.0.0",
      stableVersion: "2.0.0",
    });
  });

  it("gives the verified stream of the Environment as the Stable version, and no other Environment", async () => {
    addDemo();
    addBranch("api-app", "main", "api-app-main");
    addVerified("dev", "api-app", tags("1.0.0", "1.1.0"));
    addVerified("qa", "api-app", tags("0.9.0"));

    expect((await rowOf("api-app")).stableVersion).toBe("1.1.0");
  });

  it("gives the previous Environment as the Version source of a promoted Project, the last tag of its verified stream as the Latest version, and its own verified stream as the Stable version", async () => {
    addDemo({ applicationsToPromote: ["api-app"] });
    addBranch("api-app", "main", "api-app-main", tags("2.0.0"));
    addVerified("dev", "api-app", tags("1.0.0", "1.1.0"));
    addVerified("qa", "api-app", tags("0.9.0", "1.0.0"));

    expect(await rowOf("api-app", "demo", "qa")).toMatchObject({
      versionSource: { environment: "dev" },
      latestVersion: "1.1.0",
      stableVersion: "1.0.0",
    });
  });

  it("gives the Branch as the Version source of a Project on the first Environment, also when the Deployment promotes the Project", async () => {
    addDemo({ applicationsToPromote: ["api-app"] });
    addBranch("api-app", "main", "api-app-main", tags("2.0.0"));
    addVerified("dev", "api-app", tags("1.0.0"));

    expect(await rowOf("api-app", "demo", "dev")).toMatchObject({
      versionSource: { branch: "main" },
      latestVersion: "2.0.0",
    });
  });

  it("gives the Branch as the Version source of a Project that the Deployment does not promote, on an Environment that is not the first", async () => {
    addDemo({
      applications: ["api-app", "web-app"],
      applicationsToPromote: ["web-app"],
      inputDockerStreams: ["api-app-main", "web-app-main"],
    });
    addBranch("api-app", "main", "api-app-main", tags("1.0.0", "1.2.0"));
    addBranch("web-app", "main", "web-app-main", tags("3.0.0"));
    addVerified("dev", "api-app", tags("0.1.0"));
    addVerified("dev", "web-app", tags("2.0.0"));

    const result = await rows("demo", "qa");

    expect(
      result.map(({ project, versionSource, latestVersion }) => ({
        project,
        versionSource,
        latestVersion,
      }))
    ).toEqual([
      {
        project: "api-app",
        versionSource: { branch: "main" },
        latestVersion: "1.2.0",
      },
      {
        project: "web-app",
        versionSource: { environment: "dev" },
        latestVersion: "2.0.0",
      },
    ]);
  });

  it("gives no Version source and no Latest version for a promoted Project when the previous Environment does not exist", async () => {
    cluster.add(
      cdPipelineObject({
        name: "demo",
        applications: ["api-app"],
        applicationsToPromote: ["api-app"],
      }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 }),
      stageObject({ deployment: "demo", environment: "prod", order: 2 })
    );
    addBranch("api-app", "main", "api-app-main", tags("2.0.0"));
    addVerified("dev", "api-app", tags("1.0.0"));

    expect(await rowOf("api-app", "demo", "prod")).toMatchObject({
      versionSource: null,
      latestVersion: null,
    });
  });

  it("gives the previous Environment of the same Deployment, not an Environment of another Deployment with the order before", async () => {
    addDemo({ applicationsToPromote: ["api-app"] });
    cluster.add(
      cdPipelineObject({ name: "billing" }),
      stageObject({ deployment: "billing", environment: "sandbox", order: 0 })
    );
    addBranch("api-app", "main", "api-app-main");
    addVerified("dev", "api-app", tags("1.0.0"));

    expect(await rowOf("api-app", "demo", "qa")).toMatchObject({
      versionSource: { environment: "dev" },
      latestVersion: "1.0.0",
    });
  });

  it("gives a null Latest version and a null Stable version for a stream with no tag, for a stream with `tags: null` and for a stream that does not exist", async () => {
    addDemo({
      applications: ["api-app", "batch-app", "web-app"],
      inputDockerStreams: ["api-app-main", "batch-app-main"],
    });
    addBranch("api-app", "main", "api-app-main", []);
    cluster.add(
      codebaseBranchObject({
        name: "batch-app-main",
        project: "batch-app",
        branch: "main",
      }),
      codebaseImageStreamObject({
        name: "batch-app-main",
        project: "batch-app",
        branchResource: "batch-app-main",
        tags: null,
      })
    );
    addVerified("dev", "api-app", null);

    const result = await rows("demo", "dev");

    expect(
      result.map(
        ({ project, versionSource, latestVersion, stableVersion }) => ({
          project,
          versionSource,
          latestVersion,
          stableVersion,
        })
      )
    ).toEqual([
      {
        project: "api-app",
        versionSource: { branch: "main" },
        latestVersion: null,
        stableVersion: null,
      },
      {
        project: "batch-app",
        versionSource: { branch: "main" },
        latestVersion: null,
        stableVersion: null,
      },
      {
        project: "web-app",
        versionSource: null,
        latestVersion: null,
        stableVersion: null,
      },
    ]);
  });

  it("finds the input stream of a Project whose `inputDockerStreams` name has a dot as the stream name with a dash", async () => {
    addDemo({ inputDockerStreams: ["api-app-release-1.2"] });
    addBranch("api-app", "release/1.2", "api-app-release-1-2", tags("1.2.0"));

    expect(await rowOf("api-app")).toMatchObject({
      versionSource: { branch: "release/1.2" },
      latestVersion: "1.2.0",
    });
  });

  it("takes the input stream of the Project when `inputDockerStreams` names the stream of another Project too", async () => {
    addDemo({
      applications: ["api-app", "web-app"],
      inputDockerStreams: ["api-app-main", "web-app-main"],
    });
    addBranch("api-app", "main", "api-app-main", tags("1.0.0"));
    addBranch("web-app", "main", "web-app-main", tags("2.0.0"));

    const result = await rows("demo", "dev");

    expect(result.map((row) => row.latestVersion)).toEqual(["1.0.0", "2.0.0"]);
  });

  it("takes the first input stream by name when `inputDockerStreams` names two streams of one Project", async () => {
    addDemo({ inputDockerStreams: ["api-app-release", "api-app-main"] });
    addBranch("api-app", "release", "api-app-release", tags("2.0.0"));
    addBranch("api-app", "main", "api-app-main", tags("1.0.0"));

    expect(await rowOf("api-app")).toMatchObject({
      versionSource: { branch: "main" },
      latestVersion: "1.0.0",
    });
  });

  it.each([
    ["a Branch of another Project", { labelProject: "web-app" }],
    ["a Branch that does not exist", undefined],
  ])(
    "gives no Version source, and still the Latest version, when the stream names %s",
    async (_, branch) => {
      addDemo();
      cluster.add(
        codebaseImageStreamObject({
          name: "api-app-main",
          project: "api-app",
          branchResource: "api-app-main",
          tags: tags("1.0.0"),
        })
      );
      if (branch) {
        cluster.add(
          codebaseBranchObject({
            name: "api-app-main",
            project: "api-app",
            branch: "main",
            ...branch,
          })
        );
      }

      expect(await rowOf("api-app")).toMatchObject({
        versionSource: null,
        latestVersion: "1.0.0",
      });
    }
  );

  it("gives no Version source when the stream has no Branch label", async () => {
    addDemo();
    cluster.add(
      codebaseImageStreamObject({
        name: "api-app-main",
        project: "api-app",
        tags: tags("1.0.0"),
      })
    );

    expect(await rowOf("api-app")).toMatchObject({
      versionSource: null,
      latestVersion: "1.0.0",
    });
  });

  it("reads no stream for an `inputDockerStreams` name that is not a Kubernetes name", async () => {
    addDemo({
      inputDockerStreams: ["../../../api/v1/namespaces/edp/secrets/token"],
    });

    expect(await rowOf("api-app")).toMatchObject({
      versionSource: null,
      latestVersion: null,
    });
    expect(
      k8s.getResource.mock.calls
        .map(([config, name]) => `${config.kind} ${name}`)
        .sort()
    ).toEqual([
      "CDPipeline demo",
      "CodebaseImageStream demo-dev-api-app-verified",
    ]);
  });

  it("reads no Branch for a Branch label that is not a Kubernetes name", async () => {
    addDemo();
    cluster.add(
      codebaseImageStreamObject({
        name: "api-app-main",
        project: "api-app",
        branchResource: "../../x",
        tags: tags("1.0.0"),
      })
    );

    expect(await rowOf("api-app")).toMatchObject({
      versionSource: null,
      latestVersion: "1.0.0",
    });
    expect(
      k8s.getResource.mock.calls.filter(
        ([config]) => config.kind === "CodebaseBranch"
      )
    ).toEqual([]);
  });
});

describe("GET /rest/v1/deployments/:deployment/environments/:environment/projects: Argo CD link", () => {
  it("gives the page of Argo CD for the Application, with the labels of the Application", async () => {
    addDemo();
    cluster.add(quickLinkObject({ name: "argocd", url: "https://argo.test/" }));
    addApplication("api-app");

    const url = new URL((await rowOf("api-app")).argocdUrl as string);

    expect(url.origin).toBe("https://argo.test");
    expect(url.pathname).toBe("/applications");
    expect(url.searchParams.get("labels")).toBe(
      "app.edp.epam.com/pipeline=demo,app.edp.epam.com/stage=dev,app.edp.epam.com/app-name=api-app"
    );
  });

  it.each([
    ["no QuickLink of Argo CD", undefined],
    ["a QuickLink with an empty URL", ""],
  ])(
    "gives a null link and the rows, with no warn log line, for %s",
    async (_, url) => {
      addDemo();
      if (url !== undefined)
        cluster.add(quickLinkObject({ name: "argocd", url }));
      addApplication("api-app", { tag: "1.0.0" });

      const response = await read("demo", "dev");

      expect(response.statusCode).toBe(200);
      expect((response.json() as Body).items[0]).toMatchObject({
        deployedVersion: "1.0.0",
        argocdUrl: null,
      });
      expect(
        logLineOf(logLines, response, "argocdUrl is null")
      ).toBeUndefined();
    }
  );

  it.each([
    ["a text that is not a URL", "argocd, not a URL"],
    ["a URL with the scheme javascript", "javascript:alert(1)"],
    ["a URL with the scheme file", "file:///etc/passwd"],
  ])(
    "gives a null link, the rows and a warn log line with the request id for a QuickLink with %s",
    async (_, url) => {
      addDemo({ applications: ["api-app", "web-app"] });
      cluster.add(quickLinkObject({ name: "argocd", url }));
      addApplication("api-app", { tag: "1.0.0" });
      addApplication("web-app", { tag: "2.0.0" });

      const response = await read("demo", "dev");

      expect(response.statusCode).toBe(200);
      expect((response.json() as Body).items).toMatchObject([
        { deployedVersion: "1.0.0", argocdUrl: null },
        { deployedVersion: "2.0.0", argocdUrl: null },
      ]);
      const lines = logLines.filter((line) =>
        line.includes("argocdUrl is null")
      );
      expect(lines).toHaveLength(1);
      expect(logLineOf(logLines, response, "argocdUrl is null")).toBeDefined();
      expectNoInternalText(response.body);
    }
  );

  it("reads the QuickLink one time for all Projects", async () => {
    addDemo({ applications: ["api-app", "web-app"] });
    cluster.add(quickLinkObject({ name: "argocd", url: "https://argo.test" }));
    addApplication("api-app");
    addApplication("web-app");

    await rows("demo", "dev");

    expect(
      k8s.getResource.mock.calls.filter(
        ([config]) => config.kind === "QuickLink"
      )
    ).toHaveLength(1);
  });

  it("gives a null link, the rows and a warn log line with the request id for a fault of the cluster on the QuickLink", async () => {
    addDemo();
    addApplication("api-app", { tag: "1.0.0" });
    cluster.add(quickLinkObject({ name: "argocd", url: "https://argo.test" }));
    cluster.faultKinds.set("QuickLink", 503);

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(200);
    expect((response.json() as Body).items[0]).toMatchObject({
      deployedVersion: "1.0.0",
      argocdUrl: null,
    });
    expect(logLineOf(logLines, response, "fault of the apiserver")).toContain(
      "argocdUrl is null"
    );
    expectNoInternalText(response.body);
  });
});

describe("GET /rest/v1/deployments/:deployment/environments/:environment/projects: reads", () => {
  it("reads the CDPipeline, the Stages of the namespace, the Applications with the label selector, the input stream, the verified stream and the Branch, and the QuickLink, one time each, and no TriggerTemplate", async () => {
    addDemo({ applicationsToPromote: ["api-app"] });
    addBranch("api-app", "main", "api-app-main", tags("1.0.0"));
    addVerified("dev", "api-app", tags("0.9.0"));
    addApplication("api-app");

    await rows("demo", "dev");

    expect(
      k8s.getResource.mock.calls
        .map(
          ([config, name, namespace]) => `${config.kind} ${name} ${namespace}`
        )
        .sort()
    ).toEqual([
      "CDPipeline demo edp",
      "CodebaseBranch api-app-main edp",
      "CodebaseImageStream api-app-main edp",
      "CodebaseImageStream demo-dev-api-app-verified edp",
      "QuickLink argocd edp",
    ]);
    expect(
      k8s.listResource.mock.calls.map(([config, namespace, selector]) => [
        config.kind,
        namespace,
        selector ?? "",
      ])
    ).toEqual([
      ["Stage", "edp", ""],
      [
        "Application",
        "edp",
        "app.edp.epam.com/pipeline=demo,app.edp.epam.com/stage=dev",
      ],
    ]);
  });

  it("reads neither the input stream nor the Branch for a promoted Project on an Environment that is not the first", async () => {
    addDemo({ applicationsToPromote: ["api-app"] });
    addBranch("api-app", "main", "api-app-main", tags("1.0.0"));
    addVerified("dev", "api-app", tags("0.9.0"));
    addVerified("qa", "api-app", tags("0.8.0"));

    await rows("demo", "qa");

    expect(
      k8s.getResource.mock.calls
        .map(([config, name]) => `${config.kind} ${name}`)
        .sort()
    ).toEqual([
      "CDPipeline demo",
      "CodebaseImageStream demo-dev-api-app-verified",
      "CodebaseImageStream demo-qa-api-app-verified",
    ]);
  });

  it("reads one Branch for the Projects whose input streams carry one Branch label", async () => {
    addDemo({
      applications: ["api-app", "web-app"],
      inputDockerStreams: ["api-app-main", "web-app-main"],
    });
    addBranch("api-app", "main", "api-app-main", tags("1.0.0"));
    cluster.add(
      codebaseImageStreamObject({
        name: "web-app-main",
        project: "web-app",
        branchResource: "api-app-main",
        tags: tags("2.0.0"),
      })
    );

    const result = await rows("demo", "dev");

    expect(result.map((row) => row.versionSource)).toEqual([
      { branch: "main" },
      null,
    ]);
    expect(
      k8s.getResource.mock.calls.filter(
        ([config]) => config.kind === "CodebaseBranch"
      )
    ).toHaveLength(1);
  });

  it("gives the rows of a Deployment with 100 Projects, with one read for each stream", async () => {
    const projects = Array.from(
      { length: 100 },
      (_, i) => `app-${String(i).padStart(3, "0")}`
    );
    addDemo({
      applications: projects,
      applicationsToPromote: projects,
      inputDockerStreams: projects.map((project) => `${project}-main`),
    });
    for (const project of projects) {
      addBranch(project, "main", `${project}-main`, tags("1.0.0", "1.1.0"));
      addVerified("dev", project, tags("1.0.0"));
      addApplication(project, { environment: "qa", tag: "1.0.0" });
    }

    const result = await rows("demo", "qa");

    expect(result.map((row) => row.project)).toEqual(projects);
    expect(result.map((row) => row.versionSource)).toEqual(
      projects.map(() => ({ environment: "dev" }))
    );
    expect(result.map((row) => row.latestVersion)).toEqual(
      projects.map(() => "1.0.0")
    );
    const streamReads = k8s.getResource.mock.calls
      .filter(([config]) => config.kind === "CodebaseImageStream")
      .map(([, name]) => name);
    expect([...streamReads].sort()).toEqual(
      projects
        .flatMap((project) => [
          `demo-dev-${project}-verified`,
          `demo-qa-${project}-verified`,
        ])
        .sort()
    );
  });
});

describe("GET /rest/v1/deployments/:deployment/environments/:environment/projects: errors", () => {
  it("gives 404 deployment_not_found with the Deployment and the namespace", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b" }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 })
    );

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "deployment_not_found",
      message: "The namespace edp has no Deployment demo.",
    });
    expectNoInternalText(response.body);
    expect(
      logLineOf(logLines, response, "cdpipeline 'demo' not found")
    ).toBeDefined();
  });

  it("gives 404 environment_not_found with the Deployment and the Environment, and reads no Application", async () => {
    addDemo();

    const response = await read("demo", "uat");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "environment_not_found",
      message: "The Deployment demo has no Environment uat.",
    });
    expectNoInternalText(response.body);
    expect(
      logLineOf(
        logLines,
        response,
        "stage 'uat' of cdpipeline 'demo' not found"
      )
    ).toBeDefined();
    expect(
      k8s.listResource.mock.calls.filter(
        ([config]) => config.kind === "Application"
      )
    ).toEqual([]);
  });

  it("gives 404 environment_not_found when only a different Deployment has the Environment", async () => {
    addDemo();
    cluster.add(
      cdPipelineObject({ name: "billing" }),
      stageObject({ deployment: "billing", environment: "uat", order: 0 })
    );

    const response = await read("demo", "uat");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "environment_not_found"
    );
  });

  it("gives 403 permission_denied with the verb get for Deployments, also for an Environment that does not exist", async () => {
    addDemo();
    cluster.callerHasRbac = false;

    for (const environment of ["dev", "ghost"]) {
      const response = await read("demo", environment);

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to get Deployments in the namespace edp. ${PERMISSION_ADVICE}`,
      });
      expectNoInternalText(response.body);
    }
  });

  it.each([
    ["Stage", "list", "Environments"],
    ["Application", "list", "Applications"],
    ["CodebaseImageStream", "get", "Versions"],
    ["CodebaseBranch", "get", "Branches"],
    ["QuickLink", "get", "QuickLinks"],
  ])(
    "gives 403 permission_denied for the kind %s to a Caller who cannot read it, with no part of the rows",
    async (kind, verb, resource) => {
      addDemo();
      addBranch("api-app", "main", "api-app-main", tags("1.0.0"));
      addApplication("api-app");
      cluster.forbiddenKinds.add(kind);

      const response = await read("demo", "dev");

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to ${verb} ${resource} in the namespace edp. ${PERMISSION_ADVICE}`,
      });
      expectNoInternalText(response.body);
      expect(logLineOf(logLines, response, "cannot")).toBeDefined();
    }
  );

  it("gives 401 unauthenticated when Kubernetes refuses the token", async () => {
    cluster.faultStatus = 401;

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expectNoInternalText(response.body);
  });

  it("gives 500 with the status phrase, and the Kubernetes error in the log, for a fault of the cluster", async () => {
    addDemo();
    cluster.faultStatus = 500;

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      },
    });
    expect(
      logLineOf(logLines, response, "fault of the apiserver")
    ).toBeDefined();
  });

  it.each(["Application", "CodebaseImageStream", "CodebaseBranch"])(
    "gives 500 with the status phrase, and no part of the rows, for a fault of the kind %s",
    async (kind) => {
      addDemo();
      addBranch("api-app", "main", "api-app-main", tags("1.0.0"));
      addApplication("api-app");
      cluster.faultKinds.set(kind, 503);

      const response = await read("demo", "dev");

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal Server Error",
        },
      });
      expect(
        logLineOf(logLines, response, "fault of the apiserver")
      ).toBeDefined();
    }
  );

  it("gives 500 list_truncated, and no part of the rows, for an Application list with a continue token", async () => {
    addDemo();
    addApplication("api-app");
    cluster.truncatedKinds.add("Application");

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        reason: "list_truncated",
        message:
          "The Kubernetes API returned a part of the Application list in the namespace edp. Call again.",
      },
    });
  });

  it("refuses a call with no namespace when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await read("demo", "dev"),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it.each([
    [
      "demo",
      "dev",
      { namespace: "Team_B" },
      "`namespace` has a format that is not valid.",
    ],
    ["demo", "dev", { limit: "5" }, "`limit` is not a known field."],
    ["demo", "dev", { cursor: "abc" }, "`cursor` is not a known field."],
    ["Demo_App", "dev", {}, "`deployment` has a format that is not valid."],
    [
      "demo",
      "a".repeat(254),
      {},
      "`environment` must have 253 or fewer characters.",
    ],
  ] as [string, string, Record<string, string>, string][])(
    "refuses the Deployment %s and the Environment %s with %o, with invalid_input",
    async (deployment, environment, query, rule) => {
      expectInvalidInput(
        await read(deployment, environment, query),
        `The input is not valid. ${rule}`
      );
    }
  );

  it("gives 401 unauthenticated to a request with no session and no token", async () => {
    await app.close();
    ({ app, logLines } = await createRestTestApp("warn", null));

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
  });
});
