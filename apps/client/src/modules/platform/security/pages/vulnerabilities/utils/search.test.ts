import { PLATFORM_LIST_DEFAULT_PAGE_SIZE } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { VULNERABILITY_FILTER_DEFAULTS } from "@/modules/platform/security/components/defectdojo/FindingFilter/constants";
import type { FindingFilterValues } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import { valuesToInput } from "./search";

const given = (patch: Partial<FindingFilterValues> = {}) => ({ ...VULNERABILITY_FILTER_DEFAULTS, ...patch });

describe("valuesToInput", () => {
  it("asks for the active Runtime findings of the default clusters on the first page when no filter is set", () => {
    expect(valuesToInput(given(), {}, "krci")).toEqual({
      level: "runtime",
      namespace: "krci",
      clusters: undefined,
      workloadNamespace: undefined,
      state: "active",
      severity: undefined,
      search: undefined,
      page: 0,
      pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE,
    });
  });

  it("sends the clusters, the namespace of the workloads, the search and the filters of a Runtime list", () => {
    expect(
      valuesToInput(
        given({
          cluster: ["remote-cluster"],
          namespace: "demo-prod",
          severity: "Critical",
          state: "falsePositive",
          search: "CVE-2026-0001",
        }),
        { page: 3, rowsPerPage: 50 },
        "krci"
      )
    ).toEqual({
      level: "runtime",
      namespace: "krci",
      clusters: ["remote-cluster"],
      workloadNamespace: "demo-prod",
      state: "falsePositive",
      severity: "Critical",
      search: "CVE-2026-0001",
      page: 2,
      pageSize: 50,
    });
  });

  it("sends the codebase of a Code or Image list and drops the Runtime scope", () => {
    expect(
      valuesToInput(given({ level: "image", codebase: "demo-app", cluster: ["edge"], namespace: "x" }), {}, "krci")
    ).toEqual({
      level: "image",
      namespace: "krci",
      codebase: "demo-app",
      state: "active",
      severity: undefined,
      search: undefined,
      page: 0,
      pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE,
    });
  });

  it("narrows an Image list to the scan a tile of its block set, and to none when none is set", () => {
    expect(valuesToInput(given({ level: "image", scanner: "Anchore Grype" }), {}, "krci")).toMatchObject({
      level: "image",
      scanner: "Anchore Grype",
    });
    expect(valuesToInput(given({ level: "image", scanner: "" }), {}, "krci")).toMatchObject({ scanner: undefined });
  });

  it("opens the active findings of every project at Image for a link that carries a level and a search alone", () => {
    expect(valuesToInput(given({ level: "image", search: "CVE-2026-77459" }), {}, "krci")).toEqual({
      level: "image",
      namespace: "krci",
      codebase: undefined,
      scanner: undefined,
      state: "active",
      severity: undefined,
      search: "CVE-2026-77459",
      page: 0,
      pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE,
    });
  });

  it("opens the active findings of the default clusters at Runtime for a link that carries a level and a search alone", () => {
    expect(valuesToInput(given({ level: "runtime", search: "68121" }), {}, "krci")).toEqual({
      level: "runtime",
      namespace: "krci",
      clusters: undefined,
      workloadNamespace: undefined,
      state: "active",
      severity: undefined,
      search: "68121",
      page: 0,
      pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE,
    });
  });

  it.each(["code", "runtime"] as const)("sends no scan to a %s list, whatever the form holds", (level) => {
    expect(valuesToInput(given({ level, scanner: "Trivy Scan" }), {}, "krci")).not.toHaveProperty("scanner");
  });

  it("asks a Runtime list for the active findings when the state is Mitigated, which Runtime does not offer", () => {
    expect(valuesToInput(given({ state: "mitigated" }), {}, "krci")).toMatchObject({
      level: "runtime",
      state: "active",
    });
    expect(valuesToInput(given({ level: "code", state: "mitigated" }), {}, "krci")).toMatchObject({
      state: "mitigated",
    });
  });

  it("trims the search, and sends none for a text of spaces or one the server refuses", () => {
    expect(valuesToInput(given({ search: "  libssl " }), {}, "krci")).toMatchObject({ search: "libssl" });
    expect(valuesToInput(given({ search: "   " }), {}, "krci").search).toBeUndefined();
    expect(valuesToInput(given({ search: "a".repeat(256) }), {}, "krci").search).toBeUndefined();
  });
});
