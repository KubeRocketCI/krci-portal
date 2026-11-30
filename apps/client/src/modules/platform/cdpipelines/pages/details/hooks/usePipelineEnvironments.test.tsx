import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { PipelineEnvironments } from "@my-project/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/core/clients/queryClient";
import { useTRPCClient } from "@/core/providers/trpc";
import { pipelineEnvironmentsKey, usePipelineEnvironments } from "./usePipelineEnvironments";

vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

const query = vi.fn();

const INPUT = { namespace: "krci", cdPipeline: "demo" };

const DATA: PipelineEnvironments = {
  state: "data",
  environments: [
    { stage: "dev", runtime: { state: "notRunning", url: "https://defectdojo.example.test/asset/4" } },
    { stage: "qa", runtime: { state: "noScanData" } },
  ],
};

/** Renders the hook on the app's own query client, whose default is no refetch on mount. */
function renderEnvironments() {
  return renderHook(() => usePipelineEnvironments(INPUT), {
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  });
}

describe("usePipelineEnvironments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    vi.mocked(useTRPCClient).mockReturnValue({ defectDojo: { getPipelineEnvironments: { query } } } as never);
  });

  it("asks the server for the CDPipeline only: no Stage, no tag and no DefectDojo id", async () => {
    query.mockResolvedValue(DATA);

    const { result } = renderEnvironments();
    await waitFor(() => expect(result.current.data).toEqual(DATA));

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith({ namespace: "krci", cdPipeline: "demo" });
  });

  it("asks once for every card of the tab", async () => {
    query.mockResolvedValue(DATA);

    const cards = [renderEnvironments(), renderEnvironments(), renderEnvironments()];
    await waitFor(() => cards.forEach(({ result }) => expect(result.current.data).toEqual(DATA)));

    expect(query).toHaveBeenCalledTimes(1);
  });

  it("serves the tab again from a result with data: it asks nothing", async () => {
    query.mockResolvedValue(DATA);

    const first = renderEnvironments();
    await waitFor(() => expect(first.result.current.data).toEqual(DATA));
    first.unmount();
    const again = renderEnvironments();

    expect(again.result.current.data).toEqual(DATA);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it.each([{ state: "unreachable" }, { state: "notConfigured" }] as const)(
    "asks again when the tab opens after %o, so a retry after an outage needs no reload",
    async (answer) => {
      queryClient.setQueryData(pipelineEnvironmentsKey(INPUT), answer);
      query.mockResolvedValue(DATA);

      const { result } = renderEnvironments();
      await waitFor(() => expect(result.current.data).toEqual(DATA));

      expect(query).toHaveBeenCalledTimes(1);
    }
  );
});
