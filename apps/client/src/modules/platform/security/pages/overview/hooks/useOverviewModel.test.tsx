import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OverviewFilter } from "@/modules/platform/security/components/defectdojo/__fixtures__/filterWrappers";
import { TestProviders } from "@/test/utils";
import {
  OVERVIEW_NAMESPACE,
  recordedAnswers,
  recordedCodebases,
  recordedOutage,
  recordedRuntimeData,
  recordedScope,
  seedOverview,
  type OverviewAnswers,
} from "../__fixtures__/seed";
import { useOverviewModel } from "./useOverviewModel";

async function renderModel(answers: OverviewAnswers, initialUrl = "/") {
  const { result } = renderHook(() => useOverviewModel({ namespace: OVERVIEW_NAMESPACE, clusterName: "in-cluster" }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <TestProviders seedQueryCache={seedOverview(answers)} initialUrl={initialUrl} contentWrapper={OverviewFilter}>
        {children}
      </TestProviders>
    ),
  });
  await waitFor(() => expect(result.current?.projectsView).toBeTruthy());
  return result;
}

describe("useOverviewModel", () => {
  it("takes the places of the bar from the Runtime answer under Active, and reads none of its own", async () => {
    const result = await renderModel(recordedAnswers("active"));

    expect(result.current.scope).toEqual(recordedRuntimeData());
    expect(result.current.parts.scope.query).toBeNull();
    expect(result.current.triaged).toBe(false);
    expect(result.current.links.state).toBeUndefined();
  });

  it("reads the places of the bar itself under a state other than Active, and opens the lists on that state", async () => {
    const result = await renderModel(recordedAnswers("mitigated"), "/?state=mitigated");

    await waitFor(() => expect(result.current.scope).toEqual(recordedScope()));
    expect(result.current.parts.runtime.query).toBeNull();
    expect(result.current.parts.scope.query).not.toBeNull();
    expect(result.current.triaged).toBe(true);
    expect(result.current.links.state).toBe("mitigated");
  });

  it.each([
    ["holds no namespace product", { state: "noScanData" } as const],
    ["is unreachable", recordedOutage("unreachable").runtime],
  ])("reads the places of the bar itself under Active when the Runtime part %s", async (_, runtime) => {
    const result = await renderModel({ runtime, codebases: recordedCodebases("active") });

    await waitFor(() => expect(result.current.scope).toEqual(recordedScope()));
    expect(result.current.parts.scope.query).not.toBeNull();
  });

  it("asks no places of its own at a Level without Runtime", async () => {
    const result = await renderModel(recordedAnswers("mitigated"), "/?state=mitigated&level=code");

    expect(result.current.parts.scope.query).toBeNull();
    expect(result.current.scope).toBeNull();
    expect(result.current.projectsView?.blocks.map((block) => block.level)).toEqual(["code"]);
  });

  it("keeps the place picked in the bar in view, and opens the lists on it", async () => {
    const result = await renderModel(recordedAnswers("active"), "/?cluster=in-cluster&namespace=argocd");

    expect(result.current.runtimeView?.block.summary.total).toBe(1);
    expect(result.current.place).toEqual({ cluster: ["in-cluster"], namespace: "argocd" });
  });

  it("narrows the tabs to a severity, not the blocks", async () => {
    const all = (await renderModel(recordedAnswers("active"))).current.runtimeView;
    const critical = (await renderModel(recordedAnswers("active"), "/?severity=Critical")).current.runtimeView;

    expect(critical?.block.summary).toEqual(all?.block.summary);
    expect(critical?.tabEntries.length).toBeLessThan(all?.tabEntries.length ?? 0);
    for (const { row } of critical?.tabEntries ?? []) {
      expect((row.product?.vulnerabilities.Critical ?? 0) + (row.product?.secrets.Critical ?? 0)).toBeGreaterThan(0);
    }
  });
});
