import { renderHook } from "@testing-library/react";
import type { FindingsScope } from "@my-project/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCodebaseWatchList } from "@/k8s/api/groups/KRCI/Codebase";
import { useFindingFilterData, type FindingFilterDataOptions } from "./useFindingFilterData";
import { useFindingsScope } from "./useFindingsScope";

vi.mock("./useFindingsScope", () => ({ useFindingsScope: vi.fn() }));
vi.mock("@/k8s/api/groups/KRCI/Codebase", () => ({ useCodebaseWatchList: vi.fn() }));

const SCOPE: FindingsScope = {
  state: "data",
  defaultClusters: ["in-cluster", "remote-cluster"],
  stageClusters: ["in-cluster", "remote-cluster"],
  clusters: ["edge", "in-cluster", "remote-cluster"],
  namespaces: [],
};

function given(scope: FindingsScope, codebases: string[] = []) {
  vi.mocked(useFindingsScope).mockReturnValue({ data: scope } as ReturnType<typeof useFindingsScope>);
  vi.mocked(useCodebaseWatchList).mockReturnValue({
    data: { array: codebases.map((name) => ({ metadata: { name } })) },
  } as unknown as ReturnType<typeof useCodebaseWatchList>);
}

function filterData(options: Partial<FindingFilterDataOptions> = {}) {
  return renderHook(() => useFindingFilterData({ namespace: "krci", ...options })).result.current;
}

describe("useFindingFilterData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("gives the scope of the places, and none while the scope cannot be read", () => {
    given(SCOPE);
    expect(filterData().scope).toEqual(SCOPE);

    given({ state: "unreachable" });
    expect(filterData().scope).toBeNull();
  });

  it("reads no scope of its own when the page gives the places, also while they load", () => {
    given({ state: "unreachable" });
    const places = { ...SCOPE, namespaces: [{ cluster: "in-cluster", namespace: "argocd", environment: null }] };

    expect(filterData({ scope: places }).scope).toEqual(places);
    expect(filterData({ scope: null }).scope).toBeNull();
    expect(vi.mocked(useFindingsScope).mock.calls.map(([, options]) => options?.enabled)).toEqual([false, false]);
  });

  it("names the Codebases of the namespace in order, and reads them only when asked", () => {
    given(SCOPE, ["web", "api"]);

    expect(filterData().codebases).toEqual(["api", "web"]);
    filterData({ readCodebases: false });
    expect(useCodebaseWatchList).toHaveBeenLastCalledWith({ namespace: "krci", queryOptions: { enabled: false } });
  });
});
