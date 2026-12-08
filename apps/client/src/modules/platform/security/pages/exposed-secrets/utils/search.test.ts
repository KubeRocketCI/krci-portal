import { PLATFORM_LIST_DEFAULT_PAGE_SIZE } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { SECRET_FILTER_DEFAULTS } from "@/modules/platform/security/components/defectdojo/FindingFilter/constants";
import type { SecretFilterValues } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import { valuesToInputs } from "./search";

const given = (patch: Partial<SecretFilterValues> = {}) => ({ ...SECRET_FILTER_DEFAULTS, ...patch });

describe("valuesToInputs", () => {
  it("asks both lists for active secrets on their first page when no filter is set", () => {
    expect(valuesToInputs(given(), {}, "krci")).toEqual({
      code: {
        level: "code",
        namespace: "krci",
        codebase: undefined,
        state: "active",
        severity: undefined,
        page: 0,
        pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE,
      },
      runtime: {
        level: "runtime",
        namespace: "krci",
        clusters: undefined,
        workloadNamespace: undefined,
        state: "active",
        severity: undefined,
        page: 0,
        pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE,
      },
    });
  });

  it("gives the codebase to the code list and the clusters and namespace to the runtime list, each its own page", () => {
    const { code, runtime } = valuesToInputs(
      given({ codebase: "demo-app", cluster: ["edge"], namespace: "ingress", severity: "High" }),
      { codePage: 2, runtimePage: 4 },
      "krci"
    );

    expect(code).toMatchObject({ codebase: "demo-app", severity: "High", page: 1 });
    expect(code).not.toHaveProperty("clusters");
    expect(runtime).toMatchObject({ clusters: ["edge"], workloadNamespace: "ingress", severity: "High", page: 3 });
    expect(runtime).not.toHaveProperty("codebase");
  });

  it("sends no runtime request for Mitigated, which Runtime does not offer", () => {
    expect(valuesToInputs(given({ state: "mitigated" }), {}, "krci")).toMatchObject({
      code: { state: "mitigated" },
      runtime: null,
    });
  });

  it("sizes both lists by the rows per page", () => {
    const { code, runtime } = valuesToInputs(given(), { rowsPerPage: 50 }, "krci");

    expect(code.pageSize).toBe(50);
    expect(runtime?.pageSize).toBe(50);
  });
});
