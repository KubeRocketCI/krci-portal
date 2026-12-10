import { PLATFORM_LIST_DEFAULT_PAGE_SIZE, SCAN_FINDINGS_MAX_PAGE } from "@my-project/shared";
import { defaultParseSearch, defaultStringifySearch } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { vulnerabilitiesSearchSchema } from "@/modules/platform/security/pages/vulnerabilities/route";
import { namespaceListSearch, toPageRequest, vulnerabilityIdSearch, withPageSearch } from "./searchParams";

// The parent route of the Vulnerabilities page pulls in the tRPC client; its search is validated without it.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));

describe("toPageRequest", () => {
  it("asks for the first page of the default size when the URL says nothing", () => {
    expect(toPageRequest(undefined, undefined)).toEqual({ page: 0, pageSize: PLATFORM_LIST_DEFAULT_PAGE_SIZE });
  });

  it("asks for the 0-based page of the 1-based URL page, at most the last page a list can ask for", () => {
    expect(toPageRequest(3, 50)).toEqual({ page: 2, pageSize: 50 });
    expect(toPageRequest(SCAN_FINDINGS_MAX_PAGE + 10, 50).page).toBe(SCAN_FINDINGS_MAX_PAGE);
  });
});

describe("namespaceListSearch", () => {
  it("opens a list on one namespace of one cluster, with the severity and the state in view", () => {
    expect(
      namespaceListSearch({ cluster: "edge", namespace: "ingress" }, { severity: "High", state: "falsePositive" })
    ).toEqual({
      cluster: ["edge"],
      namespace: "ingress",
      severity: "High",
      state: "falsePositive",
    });
    expect(namespaceListSearch({ cluster: "edge", namespace: "ingress" })).toEqual({
      cluster: ["edge"],
      namespace: "ingress",
      severity: undefined,
      state: undefined,
    });
  });
});

describe("withPageSearch", () => {
  it("changes the page keys and keeps the filters of the URL", () => {
    const toPage = withPageSearch<{ page?: number; severity?: string }>({ page: 3 });

    expect(toPage({ page: 1, severity: "High" })).toEqual({ page: 3, severity: "High" });
  });
});

describe("vulnerabilityIdSearch", () => {
  /** The search as the router writes it into a link and the Vulnerabilities page reads it back. */
  const throughTheUrl = (search: object) =>
    vulnerabilitiesSearchSchema.parse(defaultParseSearch(defaultStringifySearch(search)));

  it("opens the list at a level with the id in Search, and nothing else", () => {
    expect(vulnerabilityIdSearch("image", "CVE-2099-1002")).toEqual({ level: "image", search: "CVE-2099-1002" });
    expect(vulnerabilityIdSearch("runtime", "GHSA-xvch-5gv4-984h")).toEqual({
      level: "runtime",
      search: "GHSA-xvch-5gv4-984h",
    });
  });

  it.each(["openSUSE-SU-2021:1234-1", "a/b c&d=e#f?g%h", "68121", "1e3", "true", "null"])(
    "keeps the id %s whole through the URL",
    (id) => {
      expect(throughTheUrl(vulnerabilityIdSearch("image", id))).toMatchObject({ level: "image", search: id });
    }
  );
});
