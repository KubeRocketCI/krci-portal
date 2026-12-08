import { describe, expect, it, vi } from "vitest";
import { findingsBreadcrumbs } from "./findingsBreadcrumbs";

// The route of the Overview pulls in the router and the tRPC client; the crumbs are built without them.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));

describe("findingsBreadcrumbs", () => {
  it("links the Findings crumb to the Findings Overview of the cluster, with no search parameters", () => {
    expect(findingsBreadcrumbs("in-cluster", "Exposed Secrets")).toStrictEqual([
      { label: "Security" },
      { label: "Findings", route: { to: "/c/$clusterName/security/trivy", params: { clusterName: "in-cluster" } } },
      { label: "Exposed Secrets" },
    ]);
  });
});
