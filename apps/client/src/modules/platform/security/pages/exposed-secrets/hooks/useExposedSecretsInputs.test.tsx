import { act, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider, useSearch } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_DEBOUNCE_MS } from "@/core/hooks/useDebouncedValue";
import { createTestPageRouter } from "@/test/utils/router";
import { FindingFilterProvider } from "@/modules/platform/security/components/defectdojo/FindingFilter/provider";
import { useFindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter/hooks/useFindingFilter";
import type { PageSearch } from "../utils/search";
import { exposedSecretsSearchSchema } from "../route";
import { useExposedSecretsInputs } from "./useExposedSecretsInputs";

// The parent route pulls in the tRPC client; the search is validated without it.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));

type Filter = ReturnType<typeof useFindingFilter>;

async function mountPage(url: string) {
  const pages: { code: number; runtime: number | undefined; severity: string | undefined }[] = [];
  let filter!: Filter;

  function Probe() {
    const search = useSearch({ strict: false }) as PageSearch;
    filter = useFindingFilter();
    const { code, runtime } = useExposedSecretsInputs(search, "krci");
    const next = { code: code.page, runtime: runtime?.page, severity: code.severity };
    if (JSON.stringify(pages.at(-1)) !== JSON.stringify(next)) pages.push(next);
    return <div data-testid="probe" />;
  }

  const router = createTestPageRouter({
    initialUrl: url,
    validateSearch: (search) => exposedSecretsSearchSchema.parse(search),
    component: () => (
      <FindingFilterProvider kind="secrets">
        <Probe />
      </FindingFilterProvider>
    ),
  });
  render(<RouterProvider router={router} />);
  await screen.findByTestId("probe");

  return { router, pages, getFilter: () => filter };
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, DEFAULT_DEBOUNCE_MS + 150)));

describe("the list requests of the Exposed Secrets page", () => {
  it("starts both lists at their first page after the new filters reach them, and not before", async () => {
    const { router, pages, getFilter } = await mountPage("/?codePage=2&runtimePage=3");
    expect(pages).toEqual([{ code: 1, runtime: 2, severity: undefined }]);

    act(() => getFilter().form.setFieldValue("severity", "Low"));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("codePage"));
    await settle();

    expect(router.state.location.search).not.toHaveProperty("runtimePage");
    expect(pages).toEqual([
      { code: 1, runtime: 2, severity: undefined },
      { code: 0, runtime: 0, severity: "Low" },
    ]);
  });

  it("reads the filters of a link: a namespace with its cluster narrows the Runtime list", async () => {
    const { pages, getFilter } = await mountPage("/?namespace=krci-demo-dev&cluster=in-cluster&state=mitigated");

    expect(getFilter().form.state.values).toMatchObject({
      namespace: "krci-demo-dev",
      cluster: ["in-cluster"],
      state: "mitigated",
    });
    // Mitigated: the Runtime list is left unasked.
    expect(pages).toEqual([{ code: 0, runtime: undefined, severity: undefined }]);
  });
});
