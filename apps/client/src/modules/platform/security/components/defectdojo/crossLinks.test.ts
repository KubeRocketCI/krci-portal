import type { ExposedSecretsRequest, VulnerabilitiesRequest } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { exposedSecretsSearchOf, vulnerabilitiesSearchOf } from "./crossLinks";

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

const secretsRuntime = (
  patch: Partial<Extract<ExposedSecretsRequest, { level: "runtime" }>> = {}
): ExposedSecretsRequest => ({ level: "runtime", namespace: "krci", state: "active", page: 0, pageSize: 25, ...patch });

const secretsCode = (
  patch: Partial<Extract<ExposedSecretsRequest, { level: "code" }>> = {}
): ExposedSecretsRequest => ({
  level: "code",
  namespace: "krci",
  state: "active",
  page: 0,
  pageSize: 25,
  ...patch,
});

describe('vulnerabilitiesSearchOf: where "Code vulnerabilities in this scope" and "Runtime vulnerabilities in this scope" open', () => {
  it("opens the Code list with the project and the state when it is not Active", () => {
    expect(vulnerabilitiesSearchOf(secretsCode({ codebase: "demo-app", state: "riskAccepted" }))).toEqual({
      level: "code",
      codebase: "demo-app",
      state: "riskAccepted",
    });
  });

  it("opens the Code list of every project when the page has no project", () => {
    expect(vulnerabilitiesSearchOf(secretsCode())).toEqual({ level: "code" });
  });

  it("opens the Runtime list with the namespace and its clusters, and the state when it is not Active", () => {
    expect(
      vulnerabilitiesSearchOf(
        secretsRuntime({ workloadNamespace: "demo-dev", clusters: ["in-cluster"], state: "falsePositive" })
      )
    ).toEqual({ level: "runtime", namespace: "demo-dev", cluster: ["in-cluster"], state: "falsePositive" });
  });

  it("carries the clusters only together with a namespace", () => {
    expect(vulnerabilitiesSearchOf(secretsRuntime({ clusters: ["in-cluster"] }))).toEqual({ level: "runtime" });
  });

  it("carries no severity and no key of the other level: a severity is page-wide over both sections", () => {
    const code = vulnerabilitiesSearchOf(secretsCode({ codebase: "demo-app", severity: "Critical" }));
    const runtime = vulnerabilitiesSearchOf(secretsRuntime({ workloadNamespace: "demo-dev", severity: "High" }));

    expect(code).not.toHaveProperty("severity");
    expect(runtime).not.toHaveProperty("severity");
    expect(code).not.toHaveProperty("namespace");
    expect(runtime).not.toHaveProperty("codebase");
  });
});
