import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ExposedSecretsSummaryRequest, FindingsSummary } from "@my-project/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/core/clients/queryClient";
import { useTRPCClient } from "@/core/providers/trpc";
import { useExposedSecretsSummary } from "./useExposedSecretsSummary";

vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

const query = vi.fn();

const SCOPE: ExposedSecretsSummaryRequest = { level: "code", namespace: "krci", codebase: "demo-app", state: "active" };

const DATA: FindingsSummary = { state: "notConfigured" };

function renderSummary(scope: ExposedSecretsSummaryRequest | null) {
  return renderHook((props: { scope: ExposedSecretsSummaryRequest | null }) => useExposedSecretsSummary(props.scope), {
    initialProps: { scope },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

describe("useExposedSecretsSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    vi.mocked(useTRPCClient).mockReturnValue({ defectDojo: { getExposedSecretsSummary: { query } } } as never);
    query.mockResolvedValue(DATA);
  });

  it("asks the summary of the scope it is given", async () => {
    const { result } = renderSummary(SCOPE);

    await waitFor(() => expect(result.current.data).toEqual(DATA));
    expect(query).toHaveBeenCalledWith(SCOPE);
  });

  it("asks the date of the scope apart from its counts", async () => {
    const { result } = renderSummary({ ...SCOPE, newestOnly: true });

    await waitFor(() => expect(result.current.data).toEqual(DATA));
    expect(query).toHaveBeenCalledWith({ ...SCOPE, newestOnly: true });
  });

  it("asks nothing, and has no data, where the scope is not asked for", async () => {
    const { result, rerender } = renderSummary(SCOPE);
    await waitFor(() => expect(result.current.data).toEqual(DATA));

    rerender({ scope: null });

    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("asks nothing until the installation namespace is known", () => {
    const { result } = renderSummary({ ...SCOPE, namespace: "" });

    expect(result.current.fetchStatus).toBe("idle");
    expect(query).not.toHaveBeenCalled();
  });
});
