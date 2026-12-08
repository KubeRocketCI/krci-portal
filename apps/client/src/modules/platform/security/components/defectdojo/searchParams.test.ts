import { PLATFORM_LIST_DEFAULT_PAGE_SIZE, SCAN_FINDINGS_MAX_PAGE } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { namespaceListSearch, toPageRequest, withPageSearch } from "./searchParams";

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
