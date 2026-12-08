import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider } from "@tanstack/react-router";
import { createTestPageRouter } from "@/test/utils/router";
import { FilterProvider } from "./provider";
import { useFilterContext } from "./hooks";

type Values = { q: string };
type Context = ReturnType<typeof useFilterContext<unknown, Values>>;

const DEFAULT_VALUES: Values = { q: "" };
const MATCH_FUNCTIONS = {};
const RESET_KEYS = ["page"];

function Probe({ onContext }: { onContext: (context: Context) => void }) {
  onContext(useFilterContext<unknown, Values>());
  return <div data-testid="probe" />;
}

/** The router of the app scrolls every page to the top after a navigation, as `scrollRestoration` is on. */
async function mountRouter() {
  let context!: Context;
  const router = createTestPageRouter({
    initialUrl: "/?page=4",
    scrollRestoration: true,
    component: () => (
      <FilterProvider<unknown, Values>
        defaultValues={DEFAULT_VALUES}
        matchFunctions={MATCH_FUNCTIONS}
        syncWithUrl
        resetKeys={RESET_KEYS}
      >
        <Probe onContext={(value) => (context = value)} />
      </FilterProvider>
    ),
  });
  render(<RouterProvider router={router} />);
  await screen.findByTestId("probe");
  return { router, getContext: () => context };
}

describe("FilterProvider with the scroll restoration of the router", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("leaves the page where it is on a filter write, while a plain navigation scrolls it to the top", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const { router, getContext } = await mountRouter();

    await act(async () => {
      await router.navigate({ to: "/", search: { page: 3 } as never });
    });
    await waitFor(() => expect(scrollTo).toHaveBeenCalled());

    scrollTo.mockClear();
    await act(async () => {
      getContext().form.setFieldValue("q", "abc");
    });
    await waitFor(() => expect(router.state.location.search).toEqual({ q: "abc" }));
    // The write also dropped the page, and no scroll followed it.
    await act(async () => {});
    expect(scrollTo).not.toHaveBeenCalled();

    await act(async () => {
      getContext().reset();
    });
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    await act(async () => {});
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("leaves the page where it is when values are applied with the search of a saved view in a new history entry", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const { router, getContext } = await mountRouter();
    await act(async () => {});
    scrollTo.mockClear();

    await act(async () => {
      getContext().applyValues({ q: "xyz" }, { search: { view: "v_1" }, replace: false });
    });
    await waitFor(() => expect(router.state.location.search).toEqual({ q: "xyz", view: "v_1" }));
    await act(async () => {});
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
