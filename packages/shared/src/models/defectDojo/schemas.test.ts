import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { FINDING_SEARCH_MAX_LENGTH, PLATFORM_LIST_DEFAULT_PAGE_SIZE } from "./constants.js";
import {
  environmentSummaryInputSchema,
  environmentSummarySchema,
  exposedSecretsInputSchema,
  exposedSecretsSummaryInputSchema,
  findingsScopeSchema,
  pipelineEnvironmentsInputSchema,
  pipelineEnvironmentsSchema,
  securityOverviewCodebasesInputSchema,
  securityOverviewInputSchema,
  vulnerabilitiesInputSchema,
  vulnerabilitiesSummaryInputSchema,
} from "./schemas.js";

describe("pipelineEnvironmentsInputSchema", () => {
  it("takes the CDPipeline as the route of its page names it", () => {
    const input = { namespace: "krci", cdPipeline: "demo" };

    expect(pipelineEnvironmentsInputSchema.parse(input)).toEqual(input);
  });

  it("refuses a Stage, a tag or a DefectDojo id sent along, and a value that is no Kubernetes name", () => {
    const pipeline = { namespace: "krci", cdPipeline: "demo" };

    expect(pipelineEnvironmentsInputSchema.safeParse({ ...pipeline, stages: ["dev"] }).success).toBe(false);
    expect(pipelineEnvironmentsInputSchema.safeParse({ ...pipeline, tags: ["k8s-namespace:demo-dev"] }).success).toBe(
      false
    );
    expect(pipelineEnvironmentsInputSchema.safeParse({ ...pipeline, productIds: [4] }).success).toBe(false);
    expect(pipelineEnvironmentsInputSchema.safeParse({ ...pipeline, cdPipeline: "demo/../other" }).success).toBe(false);
  });
});

describe("pipelineEnvironmentsSchema", () => {
  it("gives each Environment no scan data or the runtime states of its Stage page", () => {
    const answer = {
      state: "data",
      environments: [
        { stage: "nightly", runtime: { state: "noScanData" } },
        { stage: "stopped", runtime: { state: "notRunning", url: "https://dd.example.test/asset/9" } },
        {
          stage: "qa",
          runtime: {
            state: "clean",
            url: "https://dd.example.test/asset/5",
            lastUpload: "2026-11-23T10:00:00Z",
            secretsScanned: false,
          },
        },
      ],
    };

    expect(pipelineEnvironmentsSchema.parse(answer)).toEqual(answer);
    expect(
      pipelineEnvironmentsSchema.safeParse({
        state: "data",
        environments: [{ stage: "dev", runtime: { state: "unreachable" } }],
      }).success
    ).toBe(false);
  });
});

describe("environmentSummarySchema", () => {
  const counts = { Critical: 0, High: 1, Medium: 0, Low: 0, Info: 0 };
  const upload = "2026-11-23T10:00:00Z";
  const stopped = { workload: "deployment.old", container: "old", image: null, state: "notRunning" };
  const running = {
    workload: "deployment.demo",
    container: "demo",
    image: null,
    state: "running",
    date: upload,
    vulnerabilities: counts,
    secrets: counts,
  };
  const answer = (
    container: unknown,
    runtime: unknown = { state: "clean", url: "u", lastUpload: upload, secretsScanned: true }
  ) => ({
    state: "data",
    place: { cluster: "in-cluster", namespace: "demo-dev" },
    runtime,
    containers: { scanned: 1, withoutCodebase: 0, notRunning: 0 },
    applications: [{ codebase: "demo", state: "data", lastUpload: upload, containers: [container] }],
  });

  it("gives a running container its date and its exposed secrets by severity", () => {
    expect(environmentSummarySchema.parse(answer(running))).toEqual(answer(running));
    expect(environmentSummarySchema.safeParse(answer({ ...running, secrets: 1 })).success).toBe(false);
    expect(environmentSummarySchema.safeParse(answer({ ...running, date: undefined })).success).toBe(false);
  });

  it("takes an exposed-secrets scan that is not there as null, and a stopped container with neither date nor counts", () => {
    expect(environmentSummarySchema.safeParse(answer({ ...running, secrets: null })).success).toBe(true);
    expect(environmentSummarySchema.safeParse(answer(stopped)).success).toBe(true);
  });

  it("gives an Application its last upload, null while none of its containers runs", () => {
    const summary = answer(stopped);
    const [application] = summary.applications;

    expect(
      environmentSummarySchema.safeParse({ ...summary, applications: [{ ...application, lastUpload: null }] }).success
    ).toBe(true);
    expect(
      environmentSummarySchema.safeParse({
        ...summary,
        applications: [{ ...application, lastUpload: undefined }],
      }).success
    ).toBe(false);
  });

  it.each([
    ["clean", { state: "clean", url: "u", lastUpload: upload }],
    [
      "data",
      {
        state: "data",
        url: "u",
        vulnerabilities: counts,
        secrets: counts,
        secretsTruncated: false,
        lastUpload: upload,
      },
    ],
  ])("says in the %s runtime whether an exposed-secrets scan exists", (_, runtime) => {
    const answerOf = (secretsScanned: unknown) => answer(running, { ...runtime, secretsScanned });

    expect(environmentSummarySchema.safeParse(answerOf(true)).success).toBe(true);
    expect(environmentSummarySchema.safeParse(answerOf(false)).success).toBe(true);
    expect(environmentSummarySchema.safeParse(answerOf(undefined)).success).toBe(false);
  });
});

describe("environmentSummaryInputSchema", () => {
  it("takes the Stage as the route of the Stage page names it", () => {
    const input = { namespace: "krci", cdPipeline: "demo", stage: "dev" };

    expect(environmentSummaryInputSchema.parse(input)).toEqual(input);
  });

  it("refuses a tag or a DefectDojo id sent along, and a value that is no Kubernetes name", () => {
    const stage = { namespace: "krci", cdPipeline: "demo", stage: "dev" };

    expect(environmentSummaryInputSchema.safeParse({ ...stage, tags: ["k8s-cluster:in-cluster"] }).success).toBe(false);
    expect(environmentSummaryInputSchema.safeParse({ ...stage, productIds: [4] }).success).toBe(false);
    expect(environmentSummaryInputSchema.safeParse({ ...stage, stage: "dev/../prod" }).success).toBe(false);
  });
});

describe("securityOverviewInputSchema", () => {
  it("takes the installation namespace and counts the active findings by default", () => {
    expect(securityOverviewInputSchema.parse({ namespace: "krci" })).toEqual({ namespace: "krci", state: "active" });
  });

  it("refuses Mitigated, which Runtime has not, and a tag or a DefectDojo id sent along", () => {
    expect(securityOverviewInputSchema.safeParse({ namespace: "krci", state: "mitigated" }).success).toBe(false);
    expect(securityOverviewInputSchema.safeParse({ namespace: "krci", tags: ["k8s-cluster:in-cluster"] }).success).toBe(
      false
    );
    expect(securityOverviewInputSchema.safeParse({ namespace: "krci", productIds: [7] }).success).toBe(false);
  });
});

describe("securityOverviewCodebasesInputSchema", () => {
  it("takes every state, Mitigated too: a fixed finding of a CI scan is mitigated", () => {
    expect(securityOverviewCodebasesInputSchema.parse({ namespace: "krci", state: "mitigated" })).toEqual({
      namespace: "krci",
      state: "mitigated",
    });
  });

  it("refuses a namespace that is no Kubernetes name", () => {
    expect(securityOverviewCodebasesInputSchema.safeParse({ namespace: "krci/../x" }).success).toBe(false);
  });
});

describe("vulnerabilitiesInputSchema", () => {
  it.each(["runtime", "image"] as const)("takes one search text at the %s level, trimmed", (level) => {
    expect(vulnerabilitiesInputSchema.parse({ level, namespace: "krci", search: "  CVE-2026-0001 " }).search).toBe(
      "CVE-2026-0001"
    );
  });

  it("leaves the search out when the list is not searched", () => {
    expect(vulnerabilitiesInputSchema.parse({ level: "runtime", namespace: "krci" })).not.toHaveProperty("search");
  });

  it.each([
    ["an empty text", ""],
    ["a text of spaces", "   "],
    ["a text over the longest length", "a".repeat(FINDING_SEARCH_MAX_LENGTH + 1)],
  ])("refuses %s", (_, search) => {
    expect(vulnerabilitiesInputSchema.safeParse({ level: "runtime", namespace: "krci", search }).success).toBe(false);
  });

  it("measures a text after it is trimmed", () => {
    const padded = (length: number) => `  ${"a".repeat(length)}  `;

    expect(
      vulnerabilitiesInputSchema.safeParse({
        level: "image",
        namespace: "krci",
        search: padded(FINDING_SEARCH_MAX_LENGTH),
      }).success
    ).toBe(true);
    expect(
      vulnerabilitiesInputSchema.safeParse({
        level: "image",
        namespace: "krci",
        search: padded(FINDING_SEARCH_MAX_LENGTH + 1),
      }).success
    ).toBe(false);
  });

  it("takes a text of the longest length", () => {
    const search = "a".repeat(FINDING_SEARCH_MAX_LENGTH);

    expect(vulnerabilitiesInputSchema.safeParse({ level: "image", namespace: "krci", search }).success).toBe(true);
  });

  it.each([
    ["a vulnerability id", { vulnerabilityId: "CVE-2026-0001" }],
    ["a component", { component: "openssl" }],
    ["a tag from the browser", { tags: ["app.edp.epam.com/tenant:other"] }],
  ])("refuses %s", (_, extra) => {
    expect(vulnerabilitiesInputSchema.safeParse({ level: "runtime", namespace: "krci", ...extra }).success).toBe(false);
  });

  describe("scanner", () => {
    it.each(["Trivy Scan", "Anchore Grype"])("narrows the Image list to %s", (scanner) => {
      expect(vulnerabilitiesInputSchema.parse({ level: "image", namespace: "krci", scanner })).toMatchObject({
        scanner,
      });
    });

    it("leaves the scanner out when both scans are listed", () => {
      expect(vulnerabilitiesInputSchema.parse({ level: "image", namespace: "krci" })).not.toHaveProperty("scanner");
    });

    it.each(["code", "runtime"])("is refused at the %s level, which has one scan type to list", (level) => {
      expect(vulnerabilitiesInputSchema.safeParse({ level, namespace: "krci", scanner: "Trivy Scan" }).success).toBe(
        false
      );
    });

    it.each([
      ["a scan type of another level", "Semgrep JSON Report"],
      ["a free text", "grype"],
      ["an empty text", ""],
    ])("refuses %s", (_, scanner) => {
      expect(vulnerabilitiesInputSchema.safeParse({ level: "image", namespace: "krci", scanner }).success).toBe(false);
    });
  });
});

describe("vulnerabilitiesSummaryInputSchema", () => {
  const SCOPES = [
    ["runtime, the default clusters", { level: "runtime", namespace: "krci" }],
    [
      "runtime, one cluster and one workload namespace",
      { level: "runtime", namespace: "krci", clusters: ["core"], workloadNamespace: "demo", state: "falsePositive" },
    ],
    ["code, every codebase", { level: "code", namespace: "krci" }],
    ["image, one codebase", { level: "image", namespace: "krci", codebase: "demo-app", state: "mitigated" }],
  ] as const;

  it.each(SCOPES)("takes the scope of the list: %s", (_, scope) => {
    expect(vulnerabilitiesSummaryInputSchema.parse(scope)).toMatchObject(scope);
  });

  it("asks for the active findings when no state is given", () => {
    expect(vulnerabilitiesSummaryInputSchema.parse({ level: "image", namespace: "krci" }).state).toBe("active");
  });

  it.each([
    ["a severity", { severity: "High" }],
    ["a search text", { search: "CVE-2026-0001" }],
    ["a scanner", { scanner: "Trivy Scan" }],
    ["a page", { page: 1 }],
    ["a page size", { pageSize: 50 }],
  ])("refuses %s: a tile counts the whole scope, whatever the list shows", (_, extra) => {
    for (const level of ["runtime", "image", "code"]) {
      expect(vulnerabilitiesSummaryInputSchema.safeParse({ level, namespace: "krci", ...extra }).success).toBe(false);
    }
  });

  it("refuses a state that Runtime does not list", () => {
    expect(
      vulnerabilitiesSummaryInputSchema.safeParse({ level: "runtime", namespace: "krci", state: "mitigated" }).success
    ).toBe(false);
  });

  // The summary and the list read one scope: a field added to the scope of one must reach the other.
  it.each([
    ["runtime", [] as string[]],
    ["code", []],
    ["image", ["scanner"]],
  ])("the %s list is the summary scope plus its own filters", (level, listOnly) => {
    const keysOf = (schema: { options: readonly { shape: object }[] }, at: string) =>
      Object.keys(
        schema.options.find((arm) => {
          const levelSchema = (arm.shape as { level: z.ZodTypeAny }).level;
          return levelSchema.safeParse(at).success;
        })!.shape
      ).sort();

    expect(keysOf(vulnerabilitiesInputSchema, level)).toEqual(
      [
        ...keysOf(vulnerabilitiesSummaryInputSchema, level),
        "page",
        "pageSize",
        "search",
        "severity",
        ...listOnly,
      ].sort()
    );
  });
});

describe("exposedSecretsInputSchema", () => {
  it("takes a code list of one codebase and fills the defaults: active findings, the first page", () => {
    expect(exposedSecretsInputSchema.parse({ level: "code", namespace: "krci", codebase: "demo-app" })).toEqual({
      level: "code",
      namespace: "krci",
      codebase: "demo-app",
      state: "active",
      page: 0,
      pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE,
    });
  });

  it("takes a Mitigated code list: a fixed secret of the code is mitigated", () => {
    expect(exposedSecretsInputSchema.parse({ level: "code", namespace: "krci", state: "mitigated" }).state).toBe(
      "mitigated"
    );
  });

  it("takes a runtime list of some clusters and one namespace, and refuses Mitigated, which Runtime has not", () => {
    expect(
      exposedSecretsInputSchema.parse({
        level: "runtime",
        namespace: "krci",
        clusters: ["in-cluster"],
        workloadNamespace: "demo-dev",
        severity: "High",
      })
    ).toMatchObject({ level: "runtime", clusters: ["in-cluster"], workloadNamespace: "demo-dev", state: "active" });
    expect(
      exposedSecretsInputSchema.safeParse({ level: "runtime", namespace: "krci", state: "mitigated" }).success
    ).toBe(false);
  });

  it.each([
    ["a vulnerability id, which a secret finding has not", { vulnerabilityId: "CVE-2026-0001" }],
    ["a component, which a secret finding has not", { component: "openssl" }],
    ["a tag from the browser", { tags: ["app.edp.epam.com/tenant:other"] }],
    ["a DefectDojo test id from the browser", { test: 42 }],
  ])("refuses %s", (_, extra) => {
    expect(exposedSecretsInputSchema.safeParse({ level: "code", namespace: "krci", ...extra }).success).toBe(false);
  });

  it("refuses the Image level: the page lists secrets of the code and of running containers", () => {
    expect(exposedSecretsInputSchema.safeParse({ level: "image", namespace: "krci" }).success).toBe(false);
  });
});

describe("exposedSecretsSummaryInputSchema", () => {
  const SCOPES = [
    ["runtime, the default clusters", { level: "runtime", namespace: "krci" }],
    [
      "runtime, one cluster and one workload namespace",
      {
        level: "runtime",
        namespace: "krci",
        clusters: ["in-cluster"],
        workloadNamespace: "demo",
        state: "falsePositive",
      },
    ],
    ["code, every codebase", { level: "code", namespace: "krci" }],
    ["code, one codebase, mitigated", { level: "code", namespace: "krci", codebase: "demo-app", state: "mitigated" }],
  ] as const;

  it.each(SCOPES)("takes the scope of the list: %s", (_, scope) => {
    expect(exposedSecretsSummaryInputSchema.parse(scope)).toMatchObject(scope);
  });

  it("asks for the active findings, and every count, when no state and no newestOnly are given", () => {
    const parsed = exposedSecretsSummaryInputSchema.parse({ level: "code", namespace: "krci" });

    expect(parsed.state).toBe("active");
    expect(parsed.newestOnly).toBeUndefined();
  });

  it("takes newestOnly: the read of the date of a clean list, with no count", () => {
    expect(
      exposedSecretsSummaryInputSchema.parse({ level: "runtime", namespace: "krci", newestOnly: true })
    ).toMatchObject({ newestOnly: true });
    expect(
      exposedSecretsSummaryInputSchema.safeParse({ level: "code", namespace: "krci", newestOnly: "yes" }).success
    ).toBe(false);
  });

  it.each([
    ["a severity", { severity: "High" }],
    ["a page", { page: 1 }],
    ["a page size", { pageSize: 50 }],
    ["a search text", { search: "api key" }],
    ["a scanner", { scanner: "Trivy Scan" }],
    ["a tag from the browser", { tags: ["app.edp.epam.com/tenant:other"] }],
  ])("refuses %s: a tile counts the whole scope, whatever the list shows", (_, extra) => {
    for (const level of ["runtime", "code"]) {
      expect(exposedSecretsSummaryInputSchema.safeParse({ level, namespace: "krci", ...extra }).success).toBe(false);
    }
  });

  it("refuses the Image level, and the Mitigated state that Runtime has not", () => {
    expect(exposedSecretsSummaryInputSchema.safeParse({ level: "image", namespace: "krci" }).success).toBe(false);
    expect(
      exposedSecretsSummaryInputSchema.safeParse({ level: "runtime", namespace: "krci", state: "mitigated" }).success
    ).toBe(false);
  });

  // The summary and the list read one scope: a field added to the scope of one must reach the other.
  it.each(["runtime", "code"])("the %s list is the summary scope plus its own filters", (level) => {
    const keysOf = (schema: { options: readonly { shape: object }[] }) =>
      Object.keys(
        schema.options.find((arm) => (arm.shape as { level: z.ZodTypeAny }).level.safeParse(level).success)!.shape
      ).sort();

    expect(keysOf(exposedSecretsInputSchema)).toEqual(
      [
        ...keysOf(exposedSecretsSummaryInputSchema).filter((key) => key !== "newestOnly"),
        "page",
        "pageSize",
        "severity",
      ].sort()
    );
  });
});

describe("findingsScopeSchema", () => {
  it("carries the default clusters of a list next to the Stage clusters and every cluster", () => {
    const scope = {
      state: "data",
      defaultClusters: ["in-cluster"],
      stageClusters: ["in-cluster"],
      clusters: ["in-cluster", "edge"],
      namespaces: [],
    };

    expect(findingsScopeSchema.parse(scope)).toEqual(scope);
    expect(findingsScopeSchema.safeParse({ ...scope, defaultClusters: undefined }).success).toBe(false);
  });
});
