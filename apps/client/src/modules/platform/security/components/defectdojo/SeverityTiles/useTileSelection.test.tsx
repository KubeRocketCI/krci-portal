import { act, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { createTestPageRouter } from "@/test/utils/router";
import { exposedSecretsSearchSchema } from "@/modules/platform/security/pages/exposed-secrets/route";
import { vulnerabilitiesSearchSchema } from "@/modules/platform/security/pages/vulnerabilities/route";
import { FindingFilterProvider } from "../FindingFilter/provider";
import { useTileSelection } from "./useTileSelection";

// The parent route pulls in the tRPC client; the search is validated without it.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));

async function mountPage(url: string, kind: "vulnerabilities" | "secrets" = "vulnerabilities") {
  let tiles!: ReturnType<typeof useTileSelection>;

  function Probe() {
    tiles = useTileSelection();
    return <div data-testid="probe" />;
  }

  const router = createTestPageRouter({
    initialUrl: url,
    validateSearch: (search) =>
      kind === "secrets" ? exposedSecretsSearchSchema.parse(search) : vulnerabilitiesSearchSchema.parse(search),
    component: () => (
      <FindingFilterProvider kind={kind}>
        <Probe />
      </FindingFilterProvider>
    ),
  });
  render(<RouterProvider router={router} />);
  await screen.findByTestId("probe");

  return { router, tiles: () => tiles };
}

describe("useTileSelection", () => {
  it("reads the severity and the scan of the URL, as the page opens from a link", async () => {
    const { tiles } = await mountPage("/?level=image&severity=High&scanner=Anchore%20Grype");

    expect(tiles().selection).toEqual({ severity: "High", scanner: "Anchore Grype" });
  });

  it("has no selection on a page with no filter", async () => {
    const { tiles } = await mountPage("/");

    expect(tiles().selection).toEqual({ severity: undefined, scanner: undefined });
  });

  it("writes the severity and the scan of a press into the URL together, and a second press removes both", async () => {
    const { router, tiles } = await mountPage("/?level=image&page=3");

    act(() => tiles().select({ severity: "Critical", scanner: "Trivy Scan" }));
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({
        level: "image",
        severity: "Critical",
        scanner: "Trivy Scan",
      })
    );
    expect(router.state.location.search).not.toHaveProperty("page");
    expect(tiles().selection).toEqual({ severity: "Critical", scanner: "Trivy Scan" });

    act(() => tiles().select({}));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("severity"));
    expect(router.state.location.search).not.toHaveProperty("scanner");
    expect(router.state.location.search).toMatchObject({ level: "image" });
    expect(tiles().selection).toEqual({ severity: undefined, scanner: undefined });
  });

  it("writes the severity alone where the level has one scan, and drops a scan the link carried", async () => {
    const { router, tiles } = await mountPage("/?level=image&scanner=Trivy%20Scan");

    act(() => tiles().select({ severity: "Low" }));

    await waitFor(() => expect(router.state.location.search).toMatchObject({ severity: "Low" }));
    expect(router.state.location.search).not.toHaveProperty("scanner");
  });

  it("ignores the scan of a link to another level: it is read at Image only", async () => {
    const { tiles } = await mountPage("/?level=runtime&severity=High&scanner=Trivy%20Scan");

    expect(tiles().selection).toEqual({ severity: "High", scanner: undefined });
  });

  it("is page-wide on Exposed Secrets: the severity of a press is written alone, and a page of either list is dropped", async () => {
    const { router, tiles } = await mountPage("/?namespace=demo-dev&codePage=2&runtimePage=3", "secrets");

    act(() => tiles().select({ severity: "Critical" }));

    await waitFor(() => expect(router.state.location.search).toMatchObject({ severity: "Critical" }));
    expect(router.state.location.search).toMatchObject({ namespace: "demo-dev" });
    expect(router.state.location.search).not.toHaveProperty("scanner");
    expect(router.state.location.search).not.toHaveProperty("codePage");
    expect(router.state.location.search).not.toHaveProperty("runtimePage");
    expect(tiles().selection).toEqual({ severity: "Critical", scanner: undefined });

    act(() => tiles().select({}));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("severity"));
    expect(tiles().selection).toEqual({ severity: undefined, scanner: undefined });
  });
});
