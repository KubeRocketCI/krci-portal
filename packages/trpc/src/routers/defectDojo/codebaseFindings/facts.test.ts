import {
  K8sApiError,
  codebaseBranchLabels,
  k8sApplicationConfig,
  k8sCodebaseBranchConfig,
  k8sStageConfig,
} from "@my-project/shared";
import { describe, expect, it, vi } from "vitest";
import { createKubeReader, type KubeObject } from "../__fixtures__/kubeReader.js";
import {
  DEMO_CLUSTER,
  DEMO_CODEBASE,
  DEMO_NAMESPACE,
  makeApplication,
  makeBranch,
  makeCodebase,
  makeStage,
} from "../__fixtures__/testDoubles.js";
import { readCodebaseFacts, type CodebaseEnvironment } from "./facts.js";

const INPUT = { namespace: DEMO_NAMESPACE, name: DEMO_CODEBASE };

async function readEnvironments(
  objects: KubeObject[],
  options?: Parameters<typeof createKubeReader>[1]
): Promise<CodebaseEnvironment[]> {
  const facts = await readCodebaseFacts(createKubeReader([...DEMO_CLUSTER, ...objects], options), INPUT);
  return facts.environments;
}

function deployedTo(cdPipeline: string, stage: string, stageOptions: Parameters<typeof makeStage>[0] = {}) {
  return [
    makeApplication({ name: `${cdPipeline}-${stage}-demo-app`, pipeline: cdPipeline, stage }),
    makeStage({ cdPipeline, name: stage, namespace: `${cdPipeline}-${stage}`, ...stageOptions }),
  ];
}

describe("the default branch of a codebase", () => {
  it("is the Codebase's default branch, as written, when a CodebaseBranch has it", async () => {
    const facts = await readCodebaseFacts(
      createKubeReader([makeCodebase(DEMO_CODEBASE, "Develop"), makeBranch("Develop"), makeBranch("main")]),
      INPUT
    );

    expect(facts.defaultBranch).toBe("Develop");
    expect(facts.branches).toEqual(["Develop", "main"]);
  });

  it("is none when no CodebaseBranch has it: the portal reads only the branches it knows", async () => {
    const facts = await readCodebaseFacts(
      createKubeReader([makeCodebase(DEMO_CODEBASE, "main"), makeBranch("feature-login")]),
      INPUT
    );

    expect(facts.defaultBranch).toBeNull();
    expect(facts.branches).toEqual(["feature-login"]);
  });

  it("comes first, then the other branches by code unit", async () => {
    const facts = await readCodebaseFacts(
      createKubeReader([
        makeCodebase(DEMO_CODEBASE, "main"),
        makeBranch("feature"),
        makeBranch("main"),
        makeBranch("Release"),
      ]),
      INPUT
    );

    expect(facts.branches).toEqual(["main", "Release", "feature"]);
  });

  it("is not confirmed by a Branch whose label names the codebase and whose spec names another", async () => {
    const otherProjectsMain = makeBranch("main", "other-app");
    otherProjectsMain.metadata.labels = { [codebaseBranchLabels.codebase]: DEMO_CODEBASE };

    const facts = await readCodebaseFacts(
      createKubeReader([makeCodebase(DEMO_CODEBASE, "main"), makeBranch("feature"), otherProjectsMain]),
      INPUT
    );

    expect(facts.defaultBranch).toBeNull();
    expect(facts.branches).toEqual(["feature"]);
  });
});

describe("the Environments of a codebase", () => {
  it("are none for a codebase that no Application deploys", async () => {
    await expect(readEnvironments([])).resolves.toEqual([]);
  });

  it("are the Application and the Stage it names by its pipeline and stage labels", async () => {
    await expect(readEnvironments([makeApplication(), makeStage()])).resolves.toEqual([
      {
        cdPipeline: "demo",
        stage: "dev",
        clusterName: "in-cluster",
        namespace: "demo-dev",
        applicationName: "demo-dev-demo-app",
      },
    ]);
  });

  it("take the cluster of the Stage: a Stage on a remote cluster is read from the portal's cluster all the same", async () => {
    const [environment] = await readEnvironments(deployedTo("demo", "prod", { clusterName: "remote" }));

    expect(environment).toMatchObject({ stage: "prod", clusterName: "remote", namespace: "demo-prod" });
  });

  describe("are not made by", () => {
    it.each([
      ["an Application of another codebase", [makeApplication({ codebase: "other-app" }), makeStage()]],
      ["an Application without the pipeline label", [makeApplication({ pipeline: null }), makeStage()]],
      ["an Application without the stage label", [makeApplication({ stage: null }), makeStage()]],
      ["an Application whose Stage is missing", [makeApplication()]],
      [
        "an Application whose stage label names no Stage of its pipeline",
        [makeApplication({ stage: "qa" }), makeStage()],
      ],
      ["a Stage that no Application deploys to", [makeStage()]],
    ])("%s", async (_, objects) => {
      await expect(readEnvironments(objects)).resolves.toEqual([]);
    });

    it("an Application in another namespace than the codebase", async () => {
      await expect(readEnvironments([makeApplication({ namespace: "other-ns" }), makeStage()])).resolves.toEqual([]);
    });

    it("a Stage in another namespace than the codebase", async () => {
      await expect(
        readEnvironments([makeApplication(), makeStage({ platformNamespace: "other-ns" })])
      ).resolves.toEqual([]);
    });

    it.each([
      ["its CDPipeline", { name: "dev", namespace: "demo-dev", order: 0 }],
      ["its namespace", { cdPipeline: "demo", name: "dev", order: 0 }],
      ["its order", { cdPipeline: "demo", name: "dev", namespace: "demo-dev" }],
    ])("a Stage that lacks %s", async (_, spec) => {
      const brokenStage: KubeObject = { ...makeStage(), spec };

      await expect(readEnvironments([makeApplication(), brokenStage])).resolves.toEqual([]);
    });
  });

  it("keep the first Application by name when two name the same Stage", async () => {
    const environments = await readEnvironments([
      makeApplication({ name: "zeta-app" }),
      makeApplication({ name: "alpha-app" }),
      makeStage(),
    ]);

    expect(environments.map((environment) => environment.applicationName)).toEqual(["alpha-app"]);
  });

  it("are ordered by CDPipeline, then by the order of the Stage, then by its name", async () => {
    const environments = await readEnvironments([
      ...deployedTo("zeta", "dev", { order: 0 }),
      ...deployedTo("alpha", "prod", { order: 2 }),
      ...deployedTo("alpha", "qa", { order: 1 }),
      ...deployedTo("alpha", "dev", { order: 0 }),
      ...deployedTo("alpha", "stable", { order: 1 }),
    ]);

    expect(environments.map(({ cdPipeline, stage }) => `${cdPipeline}/${stage}`)).toEqual([
      "alpha/dev",
      "alpha/qa",
      "alpha/stable",
      "alpha/prod",
      "zeta/dev",
    ]);
  });

  it("take the first Stage by resource name when two Stages have one CDPipeline and name", async () => {
    const environments = await readEnvironments([
      makeApplication(),
      makeStage({ resourceName: "demo-dev-a", namespace: "demo-dev-a" }),
      makeStage({ resourceName: "demo-dev-b", namespace: "demo-dev-b" }),
    ]);

    expect(environments.map(({ namespace }) => namespace)).toEqual(["demo-dev-a"]);
  });

  it("order names by code unit: an upper case name comes first", async () => {
    const environments = await readEnvironments([
      ...deployedTo("demo", "perf", { order: 1 }),
      ...deployedTo("demo", "QA", { order: 1 }),
      ...deployedTo("alpha", "dev", { order: 0 }),
      ...deployedTo("Zeta", "dev", { order: 0 }),
    ]);

    expect(environments.map(({ cdPipeline, stage }) => `${cdPipeline}/${stage}`)).toEqual([
      "Zeta/dev",
      "alpha/dev",
      "demo/QA",
      "demo/perf",
    ]);
  });
});

describe("what the Environments are read with", () => {
  it("is the Applications of the codebase by label, and the Stages, in the namespace of the codebase", async () => {
    const reader = createKubeReader(DEMO_CLUSTER);
    const listResource = vi.spyOn(reader, "listResource");

    await readCodebaseFacts(reader, INPUT);

    const requests = listResource.mock.calls.map(([config, namespace, labelSelector]) => ({
      kind: config.kind,
      namespace,
      labelSelector,
    }));
    expect(requests).toContainEqual({
      kind: k8sApplicationConfig.kind,
      namespace: "krci",
      labelSelector: "app.edp.epam.com/app-name=demo-app",
    });
    expect(requests).toContainEqual({ kind: k8sStageConfig.kind, namespace: "krci", labelSelector: undefined });
  });

  describe("a list that fails with 404 or 403", () => {
    it.each([
      ["the cluster does not serve the Applications", { notServed: [k8sApplicationConfig] }],
      ["the cluster does not serve the Stages", { notServed: [k8sStageConfig] }],
      ["the user may not list the Applications", { forbidden: [k8sApplicationConfig] }],
      ["the user may not list the Stages", { forbidden: [k8sStageConfig] }],
    ])("is no Environments when %s, and the rest of the facts are read", async (_, options) => {
      const facts = await readCodebaseFacts(
        createKubeReader([...DEMO_CLUSTER, makeApplication(), makeStage()], options),
        INPUT
      );

      expect(facts.environments).toEqual([]);
      expect(facts.branches).toEqual(["main"]);
    });
  });

  describe("a read that fails with anything but 404 or 403", () => {
    it.each([
      ["the Applications", k8sApplicationConfig],
      ["the CodebaseBranches", k8sCodebaseBranchConfig],
    ])("rejects as the tRPC error of the server error, for a list of %s", async (_, failing) => {
      const reader = createKubeReader(DEMO_CLUSTER);
      vi.spyOn(reader, "listResource").mockImplementation(async (config) => {
        if (config.kind === failing.kind) {
          throw new K8sApiError(500, "Internal Server Error", "etcd is down");
        }
        return { items: [] };
      });

      await expect(readCodebaseFacts(reader, INPUT)).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        cause: { source: "k8s", statusCode: 500 },
      });
    });
  });

  it("rejects a CodebaseBranch list that the API server pages with list_truncated", async () => {
    const reader = createKubeReader(DEMO_CLUSTER, { truncated: [k8sCodebaseBranchConfig] });

    await expect(readCodebaseFacts(reader, INPUT)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      cause: { reason: "list_truncated" },
    });
  });
});
