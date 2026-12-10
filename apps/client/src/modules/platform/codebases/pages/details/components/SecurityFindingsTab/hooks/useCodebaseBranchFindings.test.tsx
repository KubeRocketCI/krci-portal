import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { CodebaseBranchFindings } from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTRPCClient } from "@/core/providers/trpc";
import { useCodebaseBranchFindings } from "./useCodebaseBranchFindings";

vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

const query = vi.fn();

const INPUT = { namespace: "krci", name: "test-go-app", level: "image" } as const;

const page = (branches: string[], hasMore: boolean): CodebaseBranchFindings => ({
  state: "data",
  branches: branches.map((branch) => ({ branch, scans: [] })),
  hasMore,
});

/** A client with the library's defaults, which refetch on mount: the hook must not rely on the app's. */
let client: QueryClient;

const BRANCHES = ["a", "b"];

function renderPages(enabled = true) {
  return renderHook(({ open, branches }) => useCodebaseBranchFindings(INPUT, branches, open), {
    initialProps: { open: enabled, branches: BRANCHES },
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

describe("useCodebaseBranchFindings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
    vi.mocked(useTRPCClient).mockReturnValue({ defectDojo: { getCodebaseBranchFindings: { query } } } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks nothing while the disclosure is closed, and the first page when it opens", async () => {
    query.mockResolvedValue(page(["feature-a"], false));

    const { result, rerender } = renderPages(false);
    expect(query).not.toHaveBeenCalled();

    rerender({ open: true, branches: BRANCHES });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));
    expect(query).toHaveBeenCalledWith({ ...INPUT, page: 0 });
  });

  it("asks the next page only while the last one says more follow", async () => {
    query.mockResolvedValueOnce(page(["a"], true)).mockResolvedValueOnce(page(["b"], false));

    const { result } = renderPages();
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(query).toHaveBeenLastCalledWith({ ...INPUT, page: 1 });
    expect(result.current.hasNextPage).toBe(false);
  });

  it("keeps the loaded pages on a remount and asks nothing again: a page costs a request per scan", async () => {
    query.mockResolvedValue(page(["a"], false));

    const first = renderPages();
    await waitFor(() => expect(first.result.current.data?.pages).toHaveLength(1));
    first.unmount();
    const second = renderPages();

    expect(second.result.current.data?.pages).toHaveLength(1);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("reads no page again when the disclosure opens again, however long it stayed closed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    query.mockResolvedValueOnce(page(["a"], true)).mockResolvedValueOnce(page(["b"], false));

    const { result, rerender } = renderPages();
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(() => result.current.fetchNextPage());
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

    rerender({ open: false, branches: BRANCHES });
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    rerender({ open: true, branches: BRANCHES });
    await act(() => Promise.resolve());

    expect(query).toHaveBeenCalledTimes(2);
    expect(result.current.data?.pages).toHaveLength(2);
  });

  it("reads the pages again from the first when the list of other branches changes: offsets of the old list no longer hold", async () => {
    query.mockResolvedValueOnce(page(["a"], true)).mockResolvedValueOnce(page(["aa"], true));

    const { result, rerender } = renderPages();
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));
    rerender({ open: true, branches: ["a", "aa", "b"] });

    await waitFor(() => expect(result.current.data?.pages[0].branches[0].branch).toBe("aa"));
    expect(query).toHaveBeenLastCalledWith({ ...INPUT, page: 0 });
    expect(result.current.data?.pages).toHaveLength(1);
  });

  it("keeps the loaded rows when a next page cannot be read, and reads that page again on a retry", async () => {
    query
      .mockResolvedValueOnce(page(["a"], true))
      .mockResolvedValueOnce({ state: "unreachable" })
      .mockResolvedValueOnce(page(["b"], false));

    const { result } = renderPages();
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    // React Query renders again only for the fields read before: the disclosure reads this one on every render.
    expect(result.current.isFetchNextPageError).toBe(false);
    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));
    expect(result.current.data?.pages).toHaveLength(1);

    await act(() => result.current.fetchNextPage());
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(query).toHaveBeenLastCalledWith({ ...INPUT, page: 1 });
  });
});
