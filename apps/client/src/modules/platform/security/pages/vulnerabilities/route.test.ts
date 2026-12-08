import { describe, expect, it, vi } from "vitest";
import { FINDING_SEARCH_MAX_LENGTH } from "@my-project/shared";
import { vulnerabilitiesSearchSchema } from "./route";

// The parent route pulls in the tRPC client; the search is validated without it.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));

describe("the search params of the vulnerability list", () => {
  it("read one cluster or a repeated cluster as a list, as a link from a Stage page names it", () => {
    expect(vulnerabilitiesSearchSchema.parse({ cluster: "in-cluster", namespace: "demo-dev" })).toMatchObject({
      cluster: ["in-cluster"],
      namespace: "demo-dev",
    });
    expect(vulnerabilitiesSearchSchema.parse({ cluster: ["in-cluster", "edge"] }).cluster).toEqual([
      "in-cluster",
      "edge",
    ]);
  });

  it("drop a cluster that no tag can hold, as the server would refuse it: a space or a comma", () => {
    expect(vulnerabilitiesSearchSchema.parse({ cluster: "a,b" }).cluster).toBeUndefined();
    expect(vulnerabilitiesSearchSchema.parse({ cluster: ["in-cluster", "a b"] }).cluster).toBeUndefined();
  });

  it("read a number where a name is expected as the name", () => {
    expect(vulnerabilitiesSearchSchema.parse({ namespace: 123 }).namespace).toBe("123");
  });

  it("drop a value they cannot use and keep the others", () => {
    expect(
      vulnerabilitiesSearchSchema.parse({
        level: "kernel",
        cluster: [],
        namespace: "Not A Name",
        severity: "Fatal",
        state: "deleted",
        page: 0,
        rowsPerPage: 7,
        search: "x".repeat(FINDING_SEARCH_MAX_LENGTH + 1),
      })
    ).toEqual({
      level: undefined,
      cluster: undefined,
      namespace: undefined,
      codebase: undefined,
      severity: undefined,
      state: undefined,
      search: undefined,
      page: undefined,
      rowsPerPage: undefined,
    });
  });

  it("read a search as typed, a number as its text, and keep a trailing space for the box", () => {
    expect(vulnerabilitiesSearchSchema.parse({ search: "CVE-2026-0001 " }).search).toBe("CVE-2026-0001 ");
    expect(vulnerabilitiesSearchSchema.parse({ search: 2026 }).search).toBe("2026");
    const longest = "x".repeat(FINDING_SEARCH_MAX_LENGTH);

    expect(vulnerabilitiesSearchSchema.parse({ search: longest }).search).toBe(longest);
  });

  it.each([
    ["null", null],
    ["a list", [1, 2]],
    ["an object", { a: 1 }],
  ])("read %s as no search", (_, search) => {
    expect(vulnerabilitiesSearchSchema.parse({ search }).search).toBeUndefined();
  });

  it("ignore the keys that a saved link of the two old text filters carries, and keep the rest", () => {
    expect(
      vulnerabilitiesSearchSchema.parse({ vulnerabilityId: "CVE-2025-68121", component: "stdlib", severity: "High" })
    ).toEqual({
      level: undefined,
      cluster: undefined,
      namespace: undefined,
      codebase: undefined,
      severity: "High",
      state: undefined,
      search: undefined,
      page: undefined,
      rowsPerPage: undefined,
    });
  });
});
