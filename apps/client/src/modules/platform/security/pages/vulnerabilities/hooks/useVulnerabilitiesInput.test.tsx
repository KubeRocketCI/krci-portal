import { act, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider, useSearch } from "@tanstack/react-router";
import type { VulnerabilitiesRequest } from "@my-project/shared";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_DEBOUNCE_MS } from "@/core/hooks/useDebouncedValue";
import { createTestPageRouter } from "@/test/utils/router";
import { FindingFilterProvider } from "@/modules/platform/security/components/defectdojo/FindingFilter/provider";
import { useFindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter/hooks/useFindingFilter";
import type { PageSearch } from "../utils/search";
import { vulnerabilitiesSearchSchema } from "../route";
import { useVulnerabilitiesInput } from "./useVulnerabilitiesInput";

// The parent route pulls in the tRPC client; the search is validated without it.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));

type Filter = ReturnType<typeof useFindingFilter>;

/** The page of the list in a real router, with the search validation of the route, as the page mounts it. */
async function mountPage(url: string) {
  const inputs: VulnerabilitiesRequest[] = [];
  let filter!: Filter;

  function Probe() {
    const search = useSearch({ strict: false }) as PageSearch;
    filter = useFindingFilter();
    const input = useVulnerabilitiesInput(search, "krci");
    const last = inputs.at(-1);
    if (JSON.stringify(last) !== JSON.stringify(input)) inputs.push(input);
    return <div data-testid="probe" />;
  }

  const router = createTestPageRouter({
    initialUrl: url,
    validateSearch: (search) => vulnerabilitiesSearchSchema.parse(search),
    component: () => (
      <FindingFilterProvider kind="vulnerabilities">
        <Probe />
      </FindingFilterProvider>
    ),
  });
  render(<RouterProvider router={router} />);
  await screen.findByTestId("probe");

  return { router, inputs, getFilter: () => filter };
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, DEFAULT_DEBOUNCE_MS + 150)));

describe("the list request of the Vulnerabilities page", () => {
  it("carries the Level and the search of the URL in its first request, and no second request follows", async () => {
    const { inputs, getFilter } = await mountPage("/?level=image&search=CVE-2099-1002");

    expect(inputs[0]).toMatchObject({ level: "image", search: "CVE-2099-1002" });
    expect(getFilter().form.state.values).toMatchObject({ level: "image", search: "CVE-2099-1002" });
    expect(getFilter().isDefaultValue).toBe(false);

    await settle();

    expect(inputs).toHaveLength(1);
  });

  it("sends one request for two parts typed within the debounce delay, and keeps a trailing space in the box and the URL", async () => {
    const { router, inputs, getFilter } = await mountPage("/");

    act(() => getFilter().form.setFieldValue("search", "CVE"));
    act(() => getFilter().form.setFieldValue("search", "CVE "));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ search: "CVE " }));
    await settle();

    expect(getFilter().form.state.values.search).toBe("CVE ");
    expect(inputs.map((input) => input.search)).toEqual([undefined, "CVE"]);
  });

  it("keeps the page of the last request until the new filters reach it: no request pairs old filters with page 1", async () => {
    const { router, inputs, getFilter } = await mountPage("/?page=4");
    expect(inputs).toEqual([expect.objectContaining({ page: 3, severity: undefined })]);

    act(() => getFilter().form.setFieldValue("severity", "High"));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("page"));
    await settle();

    expect(inputs.map(({ page, severity }) => ({ page, severity }))).toEqual([
      { page: 3, severity: undefined },
      { page: 0, severity: "High" },
    ]);
  });

  it("goes to the page the pager picks at once, as no filter is waiting", async () => {
    const { router, inputs } = await mountPage("/?severity=High");

    await act(async () => {
      await router.navigate({ to: "/", search: (prev: Record<string, unknown>) => ({ ...prev, page: 3 }) });
    });

    expect(inputs.at(-1)).toMatchObject({ page: 2, severity: "High" });
    expect(inputs).toHaveLength(2);
  });
});
