import type { VulnerabilitiesRequest } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { exposedSecretsSearchOf } from "./secretsLink";

const runtime = (
  patch: Partial<Extract<VulnerabilitiesRequest, { level: "runtime" }>> = {}
): VulnerabilitiesRequest => ({
  level: "runtime",
  namespace: "krci",
  state: "active",
  page: 0,
  pageSize: 25,
  ...patch,
});

describe('exposedSecretsSearchOf: where "Exposed secrets in this scope" opens', () => {
  it("carries the namespace of the workloads with its clusters, and the state when it is not Active", () => {
    expect(
      exposedSecretsSearchOf(
        runtime({ workloadNamespace: "demo-dev", clusters: ["in-cluster"], state: "falsePositive" })
      )
    ).toEqual({ namespace: "demo-dev", cluster: ["in-cluster"], state: "falsePositive" });
  });

  it("carries the clusters only together with a namespace: alone they would show on no control", () => {
    expect(exposedSecretsSearchOf(runtime({ clusters: ["in-cluster"] }))).toEqual({});
    expect(exposedSecretsSearchOf(runtime({ workloadNamespace: "demo-dev" }))).toEqual({ namespace: "demo-dev" });
  });

  it("carries the project of a Code list and no Runtime key", () => {
    expect(
      exposedSecretsSearchOf({
        level: "code",
        namespace: "krci",
        codebase: "demo-app",
        state: "riskAccepted",
        page: 0,
        pageSize: 25,
      })
    ).toEqual({ codebase: "demo-app", state: "riskAccepted" });
  });

  it("carries no severity: on Exposed Secrets it is page-wide over both lists, so a count could differ from what was clicked", () => {
    const search = exposedSecretsSearchOf(runtime({ severity: "Critical", search: "CVE-2026-0001" }));

    expect(search).not.toHaveProperty("severity");
    expect(search).not.toHaveProperty("search");
  });

  it("is none at the Image level: Exposed Secrets has no Image list", () => {
    expect(
      exposedSecretsSearchOf({
        level: "image",
        namespace: "krci",
        codebase: "demo-app",
        state: "active",
        page: 0,
        pageSize: 25,
      })
    ).toBeNull();
  });
});
