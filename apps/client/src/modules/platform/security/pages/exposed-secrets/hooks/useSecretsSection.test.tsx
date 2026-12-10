import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ExposedSecretsRequest, FindingsSummary, PlatformFindingsList } from "@my-project/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/core/clients/queryClient";
import { useTRPCClient } from "@/core/providers/trpc";
import { recordedDate, recordedList, recordedSummary } from "../__fixtures__/seed";
import { useSecretsSection } from "./useSecretsSection";

vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

const getList = vi.fn();
const getSummary = vi.fn();

const DEFAULT = recordedList("runtimeDefault");
const HIGH = recordedList("runtimeSeverity");
const CLEAN = recordedList("codeNoActive");
const NO_SCAN = recordedList("codeNoScanData");

const input = (patch: Partial<Extract<ExposedSecretsRequest, { level: "runtime" }>> = {}) =>
  ({ ...DEFAULT.input, ...patch }) as ExposedSecretsRequest;

/** The list answers by severity, as the server does: the page of the recording, and the narrowed one. */
function answerLists(by: (request: ExposedSecretsRequest) => PlatformFindingsList) {
  getList.mockImplementation((request: ExposedSecretsRequest) => Promise.resolve(by(request)));
}

const bySeverity = (request: ExposedSecretsRequest) => (request.severity === "High" ? HIGH.output : DEFAULT.output);

function renderSection(initial: ExposedSecretsRequest | null) {
  return renderHook(({ current }) => useSecretsSection(current), {
    initialProps: { current: initial },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

const countsOf = (state: { kind: string; part?: { counts: Record<string, number> } }) =>
  state.kind === "tiles" ? state.part?.counts : undefined;

describe("useSecretsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    vi.mocked(useTRPCClient).mockReturnValue({
      defectDojo: { getExposedSecrets: { query: getList }, getExposedSecretsSummary: { query: getSummary } },
    } as never);
  });

  it("counts the tiles from the rows of the list and asks no summary: a cold load costs the list alone", async () => {
    answerLists(bySeverity);

    const { result } = renderSection(input());
    await waitFor(() => expect(result.current.state.kind).toBe("tiles"));

    expect(countsOf(result.current.state)).toMatchObject({ Critical: 1, High: 1 });
    expect(getList).toHaveBeenCalledTimes(1);
    expect(getSummary).not.toHaveBeenCalled();
  });

  it("asks the date of a list with no row, once, and says Clean with it", async () => {
    answerLists(() => CLEAN.output);
    getSummary.mockResolvedValue(recordedDate("codeNoActive").output);

    const { result } = renderSection(CLEAN.input);
    await waitFor(() => expect(result.current.state.kind).toBe("status"));

    expect(getSummary).toHaveBeenCalledTimes(1);
    expect(getSummary).toHaveBeenCalledWith({
      level: "code",
      namespace: "krci",
      codebase: "krci-gitops",
      state: "active",
      newestOnly: true,
    });
    expect(result.current.state).toMatchObject({ part: { state: "clean", lastUpload: expect.any(String) } });
  });

  it("asks the counts of a list that passes one page, and draws the tiles from them", async () => {
    const page = Array.from({ length: 25 }, () =>
      DEFAULT.output.state === "data" ? DEFAULT.output.findings[0] : null
    );
    answerLists(() => ({ state: "data", total: 40, findings: page as never, truncated: false }));
    getSummary.mockResolvedValue(recordedSummary("runtimeDefault").output);

    const { result } = renderSection(input());
    await waitFor(() => expect(result.current.state.kind).toBe("tiles"));

    expect(getSummary).toHaveBeenCalledTimes(1);
    expect(getSummary.mock.calls[0][0]).not.toHaveProperty("newestOnly");
    expect(getSummary.mock.calls[0][0]).not.toHaveProperty("severity");
  });

  describe("the first press of a tile", () => {
    it("asks the counts of the scope once; the tiles stay until they answer; a second press asks nothing", async () => {
      answerLists(bySeverity);
      let answer: (value: FindingsSummary) => void = () => {};
      getSummary.mockReturnValue(new Promise<FindingsSummary>((resolve) => (answer = resolve)));

      const { result, rerender } = renderSection(input());
      await waitFor(() => expect(result.current.state.kind).toBe("tiles"));
      expect(getSummary).not.toHaveBeenCalled();

      rerender({ current: input({ severity: "High" }) });

      await waitFor(() => expect(getSummary).toHaveBeenCalledTimes(1));
      // The rows of the list are now High only, but the tiles are still the ones of the scope.
      expect(countsOf(result.current.state)).toMatchObject({ Critical: 1, High: 1 });

      await act(async () => answer(recordedSummary("runtimeDefault").output));
      await waitFor(() => expect(getList).toHaveBeenCalledTimes(2));
      expect(countsOf(result.current.state)).toMatchObject({ Critical: 1, High: 1 });

      rerender({ current: input({ severity: "Critical" }) });
      rerender({ current: input() });
      rerender({ current: input({ severity: "High" }) });
      await waitFor(() => expect(result.current.isFetching).toBe(false));

      expect(getSummary).toHaveBeenCalledTimes(1);
      expect(getSummary.mock.calls[0][0]).not.toHaveProperty("severity");
    });

    it("keeps a clean scope clean and asks nothing, the list included: the severity narrows no list there", async () => {
      answerLists(() => CLEAN.output);
      getSummary.mockResolvedValue(recordedDate("codeNoActive").output);

      const { result, rerender } = renderSection(CLEAN.input);
      await waitFor(() => expect(result.current.state.kind).toBe("status"));

      rerender({ current: { ...CLEAN.input, severity: "High" } as ExposedSecretsRequest });
      await waitFor(() => expect(result.current.isFetching).toBe(false));

      expect(getSummary).toHaveBeenCalledTimes(1);
      expect(getList).toHaveBeenCalledTimes(1);
      expect(result.current.state.kind).toBe("status");
    });

    it("keeps a scope with no scan as it is: no counts, no list, no flash of an empty list", async () => {
      answerLists((request) => (request.severity === undefined ? NO_SCAN.output : { ...DEFAULT.output, total: 0 }));

      const { result, rerender } = renderSection(NO_SCAN.input);
      await waitFor(() => expect(result.current.state.kind).toBe("noScanData"));

      rerender({ current: { ...NO_SCAN.input, severity: "High" } as ExposedSecretsRequest });
      await waitFor(() => expect(result.current.isFetching).toBe(false));

      expect(result.current.state.kind).toBe("noScanData");
      expect(getSummary).not.toHaveBeenCalled();
      expect(getList).toHaveBeenCalledTimes(1);
    });

    it("asks the counts with the list when the page opens with a severity: nothing was counted from rows", async () => {
      answerLists(bySeverity);
      getSummary.mockResolvedValue(recordedSummary("runtimeDefault").output);

      const { result } = renderSection(input({ severity: "High" }));

      expect(result.current.state).toEqual({ kind: "loading", showList: true });
      await waitFor(() => expect(result.current.state.kind).toBe("tiles"));
      expect(getSummary).toHaveBeenCalledTimes(1);
      expect(countsOf(result.current.state)).toMatchObject({ Critical: 1, High: 1 });
    });
  });

  it("does not take the answer of an earlier request for the answer of this one", async () => {
    getList.mockImplementation((request: ExposedSecretsRequest) =>
      request.state === "active" ? Promise.resolve(NO_SCAN.output) : new Promise(() => {})
    );

    const { result, rerender } = renderSection(NO_SCAN.input);
    await waitFor(() => expect(result.current.state.kind).toBe("noScanData"));

    rerender({ current: { ...NO_SCAN.input, state: "falsePositive" } as ExposedSecretsRequest });

    expect(result.current.state).toEqual({ kind: "loading", showList: true });
  });

  it("drops the counts it kept when the list of the same scope turns out empty: they are no longer the scope's", async () => {
    answerLists((request) =>
      request.page === 1 ? { state: "data", total: 0, findings: [], truncated: false } : DEFAULT.output
    );
    getSummary.mockReturnValue(new Promise(() => {}));

    const { result, rerender } = renderSection(input());
    await waitFor(() => expect(result.current.state.kind).toBe("tiles"));

    rerender({ current: input({ page: 1 }) });

    await waitFor(() => expect(getSummary).toHaveBeenCalledWith(expect.objectContaining({ newestOnly: true })));
    expect(result.current.state).toEqual({ kind: "loading", showList: false });
  });

  it("is Mitigated, and asks nothing, where the list is not asked for", () => {
    const { result } = renderSection(null);

    expect(result.current.state).toEqual({ kind: "mitigated" });
    expect(getList).not.toHaveBeenCalled();
    expect(getSummary).not.toHaveBeenCalled();
  });

  it("gives the answers of the reads that were made: the page says DefectDojo is unreachable from any of them", async () => {
    answerLists(() => ({ state: "unreachable" }));

    const { result } = renderSection(input());
    await waitFor(() => expect(result.current.answers).toContain("unreachable"));
  });

  it("fails with the message of the list, and retries the list alone", async () => {
    getList.mockRejectedValueOnce(new Error("Forbidden")).mockResolvedValue(DEFAULT.output);

    const { result } = renderSection(input());
    await waitFor(() => expect(result.current.state).toEqual({ kind: "loadFailed", message: "Forbidden" }));

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.state.kind).toBe("tiles"));
    expect(getSummary).not.toHaveBeenCalled();
  });
});
