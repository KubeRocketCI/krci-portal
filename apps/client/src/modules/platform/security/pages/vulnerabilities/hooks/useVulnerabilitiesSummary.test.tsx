import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { summaryScopeOf, type FindingsSummary, type VulnerabilitiesRequest } from "@my-project/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/core/clients/queryClient";
import { useTRPCClient } from "@/core/providers/trpc";
import { useVulnerabilitiesSummary, vulnerabilitiesSummaryKey } from "./useVulnerabilitiesSummary";

vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

const query = vi.fn();

const INPUT: VulnerabilitiesRequest = {
  level: "runtime",
  namespace: "krci",
  clusters: ["in-cluster"],
  state: "active",
  severity: "Critical",
  search: "CVE-2026-0001",
  page: 2,
  pageSize: 25,
};

const DATA: FindingsSummary = {
  state: "data",
  parts: [
    {
      scanType: "Trivy Operator Scan",
      state: "data",
      counts: { Critical: 3, High: 0, Medium: 0, Low: 0, Info: 0 },
      total: 3,
      lastUpload: null,
      truncated: false,
    },
  ],
};

function renderSummary(input: VulnerabilitiesRequest = INPUT) {
  return renderHook(({ current }) => useVulnerabilitiesSummary(current), {
    initialProps: { current: input },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

describe("useVulnerabilitiesSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    vi.mocked(useTRPCClient).mockReturnValue({ defectDojo: { getVulnerabilitiesSummary: { query } } } as never);
  });

  it("asks the scope only: no severity, search, scan or page", async () => {
    query.mockResolvedValue(DATA);

    const { result } = renderSummary();
    await waitFor(() => expect(result.current.data).toEqual(DATA));

    expect(query).toHaveBeenCalledWith({
      level: "runtime",
      namespace: "krci",
      clusters: ["in-cluster"],
      state: "active",
    });
  });

  it("asks nothing again when only the severity, the search, the scan or the page changes: a tile press costs the list alone", async () => {
    query.mockResolvedValue(DATA);

    const { result, rerender } = renderSummary();
    await waitFor(() => expect(result.current.data).toEqual(DATA));
    rerender({ current: { ...INPUT, severity: "High", search: undefined, page: 0 } });
    rerender({ current: { ...INPUT, severity: undefined, pageSize: 50 } });

    expect(query).toHaveBeenCalledTimes(1);
    expect(result.current.isFetching).toBe(false);
  });

  it("asks again when the scope changes", async () => {
    query.mockResolvedValue(DATA);

    const { result, rerender } = renderSummary();
    await waitFor(() => expect(result.current.data).toEqual(DATA));
    rerender({ current: { ...INPUT, state: "falsePositive" } });

    await waitFor(() => expect(query).toHaveBeenCalledTimes(2));
  });

  it("keeps no tile of the previous scope while the next scope loads: the figures of another scope are false figures", async () => {
    query.mockResolvedValueOnce(DATA).mockReturnValueOnce(new Promise(() => {}));

    const { result, rerender } = renderSummary();
    await waitFor(() => expect(result.current.data).toEqual(DATA));
    rerender({ current: { ...INPUT, workloadNamespace: "demo-dev" } });

    await waitFor(() => expect(result.current.isFetching).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it("asks again on the next visit when the kept answer says DefectDojo is unreachable", async () => {
    queryClient.setQueryData(vulnerabilitiesSummaryKey(summaryScopeOf(INPUT)), { state: "unreachable" });
    query.mockResolvedValue(DATA);

    const { result } = renderSummary();
    await waitFor(() => expect(result.current.data).toEqual(DATA));

    expect(query).toHaveBeenCalledTimes(1);
  });

  it("asks nothing until the installation namespace is known", () => {
    const { result } = renderSummary({ ...INPUT, namespace: "" });

    expect(result.current.fetchStatus).toBe("idle");
    expect(query).not.toHaveBeenCalled();
  });
});
