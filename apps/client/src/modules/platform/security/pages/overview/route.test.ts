import { describe, expect, it, vi } from "vitest";
import { securityOverviewSearchSchema, tabSearch } from "./route";

// The parent route pulls in the tRPC client; the search is validated without it.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));

describe("the search params of the Security overview", () => {
  it("read the filters the lists share, so an old link with a namespace opens filtered to it", () => {
    expect(securityOverviewSearchSchema.parse({ namespace: "demo-dev" })).toMatchObject({ namespace: "demo-dev" });
    expect(securityOverviewSearchSchema.parse({ cluster: "in-cluster", codebase: "demo-app" })).toMatchObject({
      cluster: ["in-cluster"],
      codebase: "demo-app",
    });
  });

  it("load a saved link with an Environment and drop its keys: the Namespace control names the place", () => {
    expect(securityOverviewSearchSchema.parse({ namespace: "demo-dev", cdPipeline: "demo", stage: "dev" })).toEqual({
      namespace: "demo-dev",
    });
  });

  it("drop the keys of a saved link on a tab change and keep the filters of the page", () => {
    expect(tabSearch({ cdPipeline: "demo", stage: "dev", level: "image", codebase: "demo-app" }, "codebases")).toEqual({
      level: "image",
      codebase: "demo-app",
      tab: "codebases",
    });
  });

  it("drop a value they cannot use and keep the others", () => {
    expect(
      securityOverviewSearchSchema.parse({
        level: "kernel",
        cluster: "a,b",
        namespace: "Not A Name",
        cdPipeline: "demo",
        stage: "Not A Stage",
        codebase: "demo-app",
        severity: "Fatal",
        state: "mitigated",
        tab: "pipelines",
        rowsPerPage: 25,
      })
    ).toEqual({
      level: undefined,
      cluster: undefined,
      namespace: undefined,
      codebase: "demo-app",
      severity: undefined,
      state: "mitigated",
      tab: undefined,
    });
  });
});
