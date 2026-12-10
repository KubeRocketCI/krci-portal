import { render, screen } from "@testing-library/react";
import type { FindingPlace } from "@my-project/shared";
import type { LucideIcon } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { ENTITY_ICON } from "@/k8s/constants/entity-icons";
import { renderWithRouter } from "@/test/utils/router";
import { FoundIn } from ".";

// The real route modules load `@/core/router`, the whole app shell; the links need only the two path strings.
vi.mock("@/modules/platform/cdpipelines/pages/stage-details/route", () => ({
  PATH_CDPIPELINE_STAGE_DETAILS_FULL: "/c/$clusterName/cdpipelines/$namespace/$cdPipeline/stages/$stage",
}));
vi.mock("@/modules/platform/codebases/pages/details/route", () => ({
  PATH_PROJECT_DETAILS_FULL: "/c/$clusterName/projects/$namespace/$name",
}));

const runtimePlace: FindingPlace = {
  level: "runtime",
  cluster: "core",
  namespace: "krci-demo-dev",
  workload: "api",
  container: "api",
  image: null,
  version: "1.0.0",
  environment: { cdPipeline: "demo", stage: "dev" },
  codebase: "test-go-app",
};

// The drawing, not lucide's class name: the class follows the icon's registered name, which a release can rename.
const glyph = (svg: Element | null) => svg?.innerHTML;
const glyphOf = (Icon: LucideIcon) => glyph(render(<Icon />).container.querySelector("svg"));

describe("FoundIn link icons", () => {
  it("draws the Environment link with the icon of the Environment, and the project link beside it with that of the project", async () => {
    renderWithRouter(<FoundIn place={runtimePlace} clusterName="core" namespace="krci" />);

    const environment = await screen.findByRole("link", { name: "Environment demo / dev" });
    const project = screen.getByRole("link", { name: "Security findings of test-go-app" });
    expect(glyph(environment.querySelector("svg"))).toBe(glyphOf(ENTITY_ICON.stage));
    expect(glyph(project.querySelector("svg"))).toBe(glyphOf(ENTITY_ICON.project));
    expect(glyphOf(ENTITY_ICON.stage)).not.toBe(glyphOf(ENTITY_ICON.project));
  });
});

describe("FoundIn lines", () => {
  it("offers a break after each slash of the muted line of a running container and of an image scan", async () => {
    const { container, unmount } = renderWithRouter(
      <FoundIn
        place={{ ...runtimePlace, workload: "deployment.api", container: "api/sidecar" }}
        clusterName="core"
        namespace="krci"
      />
    );
    await screen.findByRole("link", { name: "Environment demo / dev" });
    const running = container.querySelector(".text-xs.break-words");
    expect(running?.textContent).toBe("deployment.api / api/sidecar : 1.0.0");
    expect(running?.querySelectorAll("wbr")).toHaveLength(2);
    unmount();

    const image = renderWithRouter(
      <FoundIn
        place={{
          level: "image",
          codebase: "test-go-app",
          branch: "feature/x",
          image: "registry.example.com/team/app",
          version: "1.2.3",
        }}
        clusterName="core"
        namespace="krci"
      />
    );
    await screen.findByRole("link", { name: "Security findings of test-go-app" });
    const scanned = image.container.querySelector(".text-xs.break-words");
    expect(scanned?.textContent).toBe("feature/x · registry.example.com/team/app:1.2.3");
    expect(scanned?.querySelectorAll("wbr")).toHaveLength(3);
  });
});
