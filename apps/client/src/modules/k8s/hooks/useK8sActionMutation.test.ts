import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { useK8sActionMutation } from "./useK8sActionMutation";

vi.mock("@/core/components/Snackbar", () => ({
  showToast: vi.fn().mockReturnValue("toast-id"),
  dismissToast: vi.fn(),
}));

import { dismissToast, showToast } from "@/core/components/Snackbar";

function makeWrapper(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
}

describe("useK8sActionMutation", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it("shows loading -> success toast and invalidates ONLY the provided query keys on success", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, { ok: true }>({
          mutationKey: "test",
          mutationFn: async () => ({ ok: true }),
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: ({ name }) => `${name} done`,
            error: ({ name }, err) => `${name} failed: ${err.message}`,
          },
          invalidationKeys: ({ name }) => [
            ["k8s:watchList", "cluster", "ns", "deployments"],
            ["k8s:watchItem", "cluster", "ns", "deployments", name],
          ],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    await act(async () => {
      await result.current.mutateAsync({ name: "foo" });
    });

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith("Doing foo…", "loading");
      expect(showToast).toHaveBeenCalledWith("foo done", "success", expect.objectContaining({ id: "toast-id" }));
      expect(invalidateSpy).toHaveBeenCalledTimes(2);
      expect(invalidateSpy).toHaveBeenNthCalledWith(1, {
        queryKey: ["k8s:watchList", "cluster", "ns", "deployments"],
      });
      expect(invalidateSpy).toHaveBeenNthCalledWith(2, {
        queryKey: ["k8s:watchItem", "cluster", "ns", "deployments", "foo"],
      });
    });
  });

  it("does NOT invalidate any queries when the mutation fails", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, never>({
          mutationKey: "test",
          mutationFn: async () => {
            throw new Error("boom");
          },
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: () => "ok",
            error: ({ name }) => `${name} failed`,
          },
          invalidationKeys: () => [["k8s:watchList", "cluster"]],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    await act(async () => {
      await result.current.mutateAsync({ name: "foo" }).catch(() => {});
    });

    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("does NOT fire the error toast when query invalidation rejects after a successful mutation", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries").mockRejectedValueOnce(new Error("cache error"));

    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, { ok: true }>({
          mutationKey: "test",
          mutationFn: async () => ({ ok: true }),
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: ({ name }) => `${name} done`,
            error: ({ name }) => `${name} failed`,
          },
          invalidationKeys: () => [["k8s:watchList", "cluster", "ns", "deployments"]],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    // Mutation should resolve successfully despite invalidation throwing
    await act(async () => {
      await result.current.mutateAsync({ name: "foo" });
    });

    await waitFor(() => {
      // Success toast must appear
      expect(showToast).toHaveBeenCalledWith("foo done", "success", expect.anything());
      // Error toast must NOT appear
      const calls = (showToast as ReturnType<typeof vi.fn>).mock.calls;
      const errorCalls = calls.filter(([, type]) => type === "error");
      expect(errorCalls).toHaveLength(0);
      // Invalidation was attempted
      expect(invalidateSpy).toHaveBeenCalledTimes(1);
    });
  });

  it("uses successSeverity for the toast of a resolved mutation", async () => {
    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, { failed: number }>({
          mutationKey: "test",
          mutationFn: async () => ({ failed: 1 }),
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: ({ name }) => `${name} partly done`,
            error: ({ name }) => `${name} failed`,
          },
          successSeverity: (_, output) => (output.failed ? "warning" : "success"),
          invalidationKeys: () => [],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    await act(async () => {
      await result.current.mutateAsync({ name: "foo" });
    });

    expect(showToast).toHaveBeenCalledWith("foo partly done", "warning", expect.objectContaining({ id: "toast-id" }));
  });

  it("adds successToastOptions of the output to the success toast", async () => {
    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, { created: string }>({
          mutationKey: "test",
          mutationFn: async () => ({ created: "run-x7k2q" }),
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: (_, { created }) => `${created} created`,
            error: ({ name }) => `${name} failed`,
          },
          successToastOptions: (_, { created }) => ({
            duration: 8000,
            externalLink: { url: `https://portal.example.com/${created}`, text: "Open" },
          }),
          invalidationKeys: () => [],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    await act(async () => {
      await result.current.mutateAsync({ name: "foo" });
    });

    expect(showToast).toHaveBeenCalledWith("run-x7k2q created", "success", {
      duration: 8000,
      externalLink: { url: "https://portal.example.com/run-x7k2q", text: "Open" },
      id: "toast-id",
    });
  });

  it("dismisses the loading toast without a success toast when report is none", async () => {
    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, { ok: true }>({
          mutationKey: "test",
          mutationFn: async () => ({ ok: true }),
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: ({ name }) => `${name} done`,
            error: ({ name }) => `${name} failed`,
          },
          report: "none",
          invalidationKeys: () => [],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    await act(async () => {
      await result.current.mutateAsync({ name: "foo" });
    });

    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith("Doing foo…", "loading");
    expect(dismissToast).toHaveBeenCalledWith("toast-id");
  });

  it("still shows the error toast when report is none", async () => {
    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, never>({
          mutationKey: "test",
          mutationFn: async () => {
            throw new Error("boom");
          },
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: () => "ok",
            error: ({ name }) => `${name} failed`,
          },
          report: "none",
          invalidationKeys: () => [],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    await act(async () => {
      await result.current.mutateAsync({ name: "foo" }).catch(() => {});
    });

    expect(dismissToast).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      "foo failed",
      "error",
      expect.objectContaining({ id: "toast-id", description: "boom" })
    );
  });

  it("shows loading -> error toast with err.message in description on failure", async () => {
    const { result } = renderHook(
      () =>
        useK8sActionMutation<{ name: string }, never>({
          mutationKey: "test",
          mutationFn: async () => {
            throw new Error("boom");
          },
          messages: {
            loading: ({ name }) => `Doing ${name}…`,
            success: () => "ok",
            error: ({ name }) => `${name} failed`,
          },
          invalidationKeys: () => [],
        }),
      { wrapper: makeWrapper(queryClient) }
    );

    await act(async () => {
      await result.current.mutateAsync({ name: "foo" }).catch(() => {});
    });

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        "foo failed",
        "error",
        expect.objectContaining({ id: "toast-id", description: "boom" })
      );
    });
  });
});
