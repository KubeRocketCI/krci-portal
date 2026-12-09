import { defaultParseSearch, defaultStringifySearch } from "@tanstack/react-router";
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

  it("read the scan of an Image list as one of the two Image scans, and drop any other text", () => {
    const image = (scanner: string) => vulnerabilitiesSearchSchema.parse({ level: "image", scanner }).scanner;

    expect(image("Anchore Grype")).toBe("Anchore Grype");
    expect(image("Trivy Scan")).toBe("Trivy Scan");
    expect(image("Gitleaks Scan")).toBeUndefined();
    expect(image("trivy scan")).toBeUndefined();
  });

  it.each([["code"], ["runtime"], [undefined]])(
    "read no scan at the %s level: only an Image list has two scans",
    (level) => {
      expect(vulnerabilitiesSearchSchema.parse({ level, scanner: "Trivy Scan" }).scanner).toBeUndefined();
    }
  );

  it("keep the level of a link that carries a scan and drop the scan only", () => {
    expect(vulnerabilitiesSearchSchema.parse({ level: "code", scanner: "Trivy Scan", severity: "High" })).toMatchObject(
      {
        level: "code",
        scanner: undefined,
        severity: "High",
      }
    );
  });

  it.each([["CVE-2025-68121"], ["GHSA:abcd-1234"], ["68121"], ["1e3"], ["true"]])(
    "read the id %s of a link, as the router writes and parses it, unchanged and as text",
    (id) => {
      const written = defaultStringifySearch({ level: "image", search: id });
      const parsed = defaultParseSearch(written);

      expect(vulnerabilitiesSearchSchema.parse(parsed)).toMatchObject({ level: "image", search: id });
    }
  );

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
        scanner: "Nessus",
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
      scanner: undefined,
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
      scanner: undefined,
      search: undefined,
      page: undefined,
      rowsPerPage: undefined,
    });
  });
});
