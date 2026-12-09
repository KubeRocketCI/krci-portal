import { describe, expect, it, vi } from "vitest";
import type { ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import { environmentLinks } from "./environmentLinks";

// Stand-ins for the route modules, which pull in the router and the sign-in; the paths copy `PATH_VULNERABILITIES_FULL`,
// `PATH_EXPOSED_SECRETS_FULL` and `PATH_PROJECT_DETAILS_FULL`.
vi.mock("@/modules/platform/security/pages/vulnerabilities/route", () => ({
  PATH_VULNERABILITIES_FULL: "/c/$clusterName/security/trivy/vulnerabilities",
}));
vi.mock("@/modules/platform/security/pages/exposed-secrets/route", () => ({
  PATH_EXPOSED_SECRETS_FULL: "/c/$clusterName/security/container/exposed-secrets",
}));
vi.mock("@/modules/platform/codebases/pages/details/route", () => ({
  PATH_PROJECT_DETAILS_FULL: "/c/$clusterName/projects/$namespace/$name",
}));

// A namespace and a cluster that no name of a Deployment or an Environment builds.
const place = { cluster: "edge-cluster", namespace: "team-sandbox" };
const links = environmentLinks({ clusterName: "in-cluster", place });

interface RouteProps {
  to: string;
  params: Record<string, string>;
  search: Record<string, unknown>;
}

/** What the link renders to: the router link and the route, params and search it carries. */
function routeOf(target: ChipLinkTarget): RouteProps {
  if (!("render" in target)) throw new Error("The target is an external link");
  return target.render({ children: null, "aria-label": "name" }).props as RouteProps;
}

describe("environmentLinks", () => {
  it("opens the Vulnerabilities list of the place at the runtime level, on the portal's cluster", () => {
    expect(routeOf(links.vulnerabilities.all)).toMatchObject({
      to: "/c/$clusterName/security/trivy/vulnerabilities",
      params: { clusterName: "in-cluster" },
      search: { level: "runtime", cluster: ["edge-cluster"], namespace: "team-sandbox" },
    });
  });

  it("opens the Exposed Secrets list of the place", () => {
    const { search, ...route } = routeOf(links.secrets.all);

    expect(route).toMatchObject({
      to: "/c/$clusterName/security/container/exposed-secrets",
      params: { clusterName: "in-cluster" },
    });
    expect(search).toMatchObject({ cluster: ["edge-cluster"], namespace: "team-sandbox" });
  });

  it("sets the severity of a block on the list of its bar and no other filter", () => {
    expect(routeOf(links.vulnerabilities.bySeverity("Critical")).search).toMatchObject({
      level: "runtime",
      cluster: ["edge-cluster"],
      namespace: "team-sandbox",
      severity: "Critical",
    });
    expect(routeOf(links.secrets.bySeverity("High")).search).toMatchObject({
      cluster: ["edge-cluster"],
      namespace: "team-sandbox",
      severity: "High",
    });
    expect(routeOf(links.vulnerabilities.all).search).not.toHaveProperty("severity", expect.anything());
  });

  it("describes the target in the portal's words, for the end of the accessible name", () => {
    expect(links.vulnerabilities.all.linkLabel).toBe("all severities in this Environment");
    expect(links.secrets.all.linkLabel).toBe("all severities in this Environment");
    expect(links.vulnerabilities.bySeverity("Low").linkLabel).toBe("vulnerabilities in this Environment");
    expect(links.secrets.bySeverity("Low").linkLabel).toBe("exposed secrets in this Environment");
  });
});
