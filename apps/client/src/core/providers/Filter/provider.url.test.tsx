import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RouterProvider } from "@tanstack/react-router";
import { useStore } from "@tanstack/react-form";
import { PipelineRun } from "@my-project/shared";
import { createTestRouter } from "@/test/utils/router";
import { pipelineRunFilterProviderProps } from "@/modules/platform/tekton/components/PipelineRunList/components/Filter/constants";
import { PipelineRunListFilterValues } from "@/modules/platform/tekton/components/PipelineRunList/components/Filter/types";
import { FilterProvider } from "./provider";
import { useFilterContext } from "./hooks";

function ValuesProbe() {
  const { form } = useFilterContext<PipelineRun, PipelineRunListFilterValues>();
  const values = useStore(form.store, (state) => state.values);
  return <div data-testid="values">{JSON.stringify(values)}</div>;
}

/** Mounts the PipelineRun filter in a real router at `search`; provider.test.tsx mocks `useSearch`. */
const readFilterValues = async (search: string) => {
  const router = createTestRouter(
    () => (
      <FilterProvider {...pipelineRunFilterProviderProps}>
        <ValuesProbe />
      </FilterProvider>
    ),
    `/${search}`
  );
  render(<RouterProvider router={router} />);
  return JSON.parse((await screen.findByTestId("values")).textContent ?? "{}");
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params)}`;

describe("FilterProvider URL values through the router", () => {
  it("reads a string filter that the router parsed to another type as its canonical text", async () => {
    const values = await readFilterValues(
      query({ search: "1e3", pipelineType: "null", status: "true", namespaces: '{"length":1}' })
    );

    expect(values).toMatchObject({
      search: "1000",
      pipelineType: "null",
      status: "succeeded",
      namespaces: ['{"length":1}'],
    });
  });

  it("reads a list filter value that is not a list as one element", async () => {
    const values = await readFilterValues(query({ codebases: "my-app", namespaces: "17" }));

    expect(values).toMatchObject({ codebases: ["my-app"], namespaces: ["17"] });
  });

  it("drops list elements that are not scalars", async () => {
    const values = await readFilterValues(query({ codebases: '["my-app",17,{"a":1},null,["b"]]' }));

    expect(values).toMatchObject({ codebases: ["my-app", "17"] });
  });

  it("keeps the default for an empty param", async () => {
    const values = await readFilterValues("?pipelineType=&codebases=&search=");

    expect(values).toMatchObject({ pipelineType: "all", codebases: [], search: "" });
  });
});
