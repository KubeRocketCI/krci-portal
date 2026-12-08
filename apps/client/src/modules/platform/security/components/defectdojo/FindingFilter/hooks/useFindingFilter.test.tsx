import { act, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { FilterProvider, useFilterContext } from "@/core/providers/Filter";
import { createTestPageRouter } from "@/test/utils/router";
import { VULNERABILITY_FILTER_DEFAULTS } from "../constants";
import { FindingFilterProvider } from "../provider";
import { VALUE_RULES, normalizeFindingValues } from "../utils";
import { useFindingFilter } from "./useFindingFilter";

type Filter = ReturnType<typeof useFindingFilter>;

async function mountFilter(url: string) {
  let filter!: Filter;

  function Probe() {
    filter = useFindingFilter();
    return <div data-testid="probe" />;
  }

  const router = createTestPageRouter({
    initialUrl: url,
    component: () => (
      <FindingFilterProvider kind="vulnerabilities">
        <Probe />
      </FindingFilterProvider>
    ),
  });
  render(<RouterProvider router={router} />);
  await screen.findByTestId("probe");

  return { router, getFilter: () => filter };
}

describe("patchValues: a change of Level reaches the form and the URL with the Level rules applied", () => {
  it("clears the Project and turns Mitigated into Active when the Level goes to Runtime", async () => {
    const { router, getFilter } = await mountFilter("/?level=image&codebase=demo-app&state=mitigated");

    act(() => getFilter().patchValues({ level: "runtime" }));

    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(getFilter().form.state.values).toMatchObject({ level: "runtime", codebase: "", state: "active" });
  });

  it("clears the Namespace and its cluster when the Level goes to Code", async () => {
    const { router, getFilter } = await mountFilter("/?namespace=krci-demo-dev&cluster=%5B%22in-cluster%22%5D");

    act(() => getFilter().patchValues({ level: "code" }));

    await waitFor(() => expect(router.state.location.search).toEqual({ level: "code" }));
    expect(getFilter().form.state.values).toMatchObject({ level: "code", namespace: "", cluster: [] });
  });
});

describe("a Search of spaces is no Search: Clear does not show for it and the URL does not carry it", () => {
  it("is empty in the form when it comes from a link", async () => {
    const { getFilter } = await mountFilter("/?search=%20");

    expect(getFilter().form.state.values.search).toBe("");
    expect(getFilter().isDefaultValue).toBe(true);
  });

  it("is emptied by a write and left out of the URL", async () => {
    const { router, getFilter } = await mountFilter("/?severity=High");

    act(() => getFilter().patchValues({ search: "  " }));

    await waitFor(() => expect(router.state.location.search).toEqual({ severity: "High" }));
    expect(getFilter().form.state.values.search).toBe("");
  });

  it("keeps a text that ends in a space, as it is typed", async () => {
    const { router, getFilter } = await mountFilter("/");

    act(() => getFilter().patchValues({ search: "libc " }));

    await waitFor(() => expect(router.state.location.search).toEqual({ search: "libc " }));
    expect(getFilter().form.state.values.search).toBe("libc ");
    expect(getFilter().isDefaultValue).toBe(false);
  });
});

describe("patchValues: the keys of an old link are dropped by the first write", () => {
  it("removes the id and the component of a link saved before the Search, and keeps the other keys", async () => {
    const { router, getFilter } = await mountFilter("/?vulnerabilityId=CVE-2025-68121&component=stdlib&tab=info");

    act(() => getFilter().patchValues({ severity: "High" }));

    await waitFor(() => expect(router.state.location.search).toEqual({ severity: "High", tab: "info" }));
  });
});

describe("a value with no control of its own, added to the form later: Clear counts it and the Level rules reach it", () => {
  const EXTRA_DEFAULTS = { ...VULNERABILITY_FILTER_DEFAULTS, extra: "" };
  type ExtraValues = typeof EXTRA_DEFAULTS;
  const EXTRA_RULES: Parameters<typeof normalizeFindingValues>[1] = [
    ...VALUE_RULES,
    { name: "extra", reset: "", inert: (view) => !view.place },
  ];
  const normalizeWithExtra = (values: Partial<ExtraValues>) => normalizeFindingValues(values, EXTRA_RULES);

  async function mountWithExtra(url: string) {
    let filter!: ReturnType<typeof useFilterContext<unknown, ExtraValues>>;

    function Probe() {
      filter = useFilterContext<unknown, ExtraValues>();
      return <div data-testid="probe" />;
    }

    const router = createTestPageRouter({
      initialUrl: url,
      component: () => (
        <FilterProvider<unknown, ExtraValues>
          defaultValues={EXTRA_DEFAULTS}
          matchFunctions={{}}
          normalizeUrlValues={normalizeWithExtra}
          syncWithUrl
        >
          <Probe />
        </FilterProvider>
      ),
    });
    render(<RouterProvider router={router} />);
    await screen.findByTestId("probe");

    return { router, getFilter: () => filter };
  }

  it("shows Clear for it, writes it to the URL, and Clear returns it to its default", async () => {
    const { router, getFilter } = await mountWithExtra("/");
    expect(getFilter().isDefaultValue).toBe(true);

    act(() => getFilter().form.setFieldValue("extra", "x"));

    await waitFor(() => expect(router.state.location.search).toEqual({ extra: "x" }));
    expect(getFilter().isDefaultValue).toBe(false);

    act(() => getFilter().reset());

    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(getFilter().isDefaultValue).toBe(true);
  });

  it("clears it when the Level goes to one that hides it", async () => {
    const { router, getFilter } = await mountWithExtra("/?extra=x");
    expect(getFilter().form.state.values.extra).toBe("x");

    act(() => getFilter().applyValues({ ...getFilter().form.state.values, level: "image" }));

    await waitFor(() => expect(router.state.location.search).toEqual({ level: "image" }));
    expect(getFilter().form.state.values).toMatchObject({ level: "image", extra: "" });
  });

  it.each([
    ["image", ""],
    ["runtime", "x"],
  ] as const)("loads a link at the %s level with extra %j: the Level rules reach it", async (level, extra) => {
    const { getFilter } = await mountWithExtra(`/?level=${level}&extra=x`);

    expect(getFilter().form.state.values).toMatchObject({ level, extra });
  });
});
