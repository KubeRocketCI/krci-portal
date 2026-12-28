import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { CodebaseSecurityLine } from "@my-project/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/core/clients/queryClient";
import { useTRPCClient } from "@/core/providers/trpc";
import { recorded } from "../__fixtures__/seed";
import { codebaseSecurityLineKey, useCodebaseSecurityLine } from "./useCodebaseSecurityLine";

vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

const query = vi.fn();

const INPUT = { namespace: "krci", name: "test-go-app" };

const DATA = recorded("test-go-app").line;

const NOT_SCANNED: CodebaseSecurityLine = {
  state: "data",
  levels: { code: { scans: [] }, image: { scans: [] }, runtime: { environments: [] } },
};

/** The query client of the app: it does not refetch on mount unless a hook asks for it. */
function renderLine() {
  return renderHook(() => useCodebaseSecurityLine(INPUT), {
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  });
}

describe("useCodebaseSecurityLine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    vi.mocked(useTRPCClient).mockReturnValue({ defectDojo: { getCodebaseSecurityLine: { query } } } as never);
  });

  it("asks the server once, for the codebase only: no tag and no DefectDojo id", async () => {
    query.mockResolvedValue(DATA);

    const { result } = renderLine();
    await waitFor(() => expect(result.current.data).toEqual(DATA));

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith({ namespace: "krci", name: "test-go-app" });
  });

  it("keeps a line with data: opening the Overview tab again asks nothing", async () => {
    query.mockResolvedValue(DATA);

    const first = renderLine();
    await waitFor(() => expect(first.result.current.data).toEqual(DATA));
    first.unmount();
    const second = renderLine();

    expect(second.result.current.data).toEqual(DATA);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("asks again on the next visit to a project that had no scan, so its first scan shows without a reload", async () => {
    queryClient.setQueryData(codebaseSecurityLineKey(INPUT), NOT_SCANNED);
    query.mockResolvedValue(DATA);

    const { result } = renderLine();

    await waitFor(() => expect(result.current.data).toEqual(DATA));
  });

  it.each([{ state: "unreachable" }, { state: "notConfigured" }] as const)(
    "asks again on the next visit when the kept line is %o, so a retry after an outage needs no reload",
    async (answer) => {
      queryClient.setQueryData(codebaseSecurityLineKey(INPUT), answer);
      query.mockResolvedValue(DATA);

      const { result } = renderLine();
      await waitFor(() => expect(result.current.data).toEqual(DATA));

      expect(query).toHaveBeenCalledTimes(1);
    }
  );
});
