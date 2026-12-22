import { DEFECTDOJO_SEVERITIES, totalOf } from "@my-project/shared";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/utils/router";
import {
  TESTBED_COUNTS,
  TESTBED_SECRETS,
} from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { EnvironmentSecurity } from ".";

// The real route module loads `@/core/router/routes` and with it the root route and its components; the link needs
// only the path string.
vi.mock("@/modules/platform/cdpipelines/pages/stage-details/route", () => ({
  PATH_CDPIPELINE_STAGE_DETAILS_FULL: "/c/$clusterName/cdpipelines/$namespace/$cdPipeline/stages/$stage",
}));

const PARAMS = { clusterName: "in-cluster", namespace: "krci", cdPipeline: "demo", stage: "dev" };

describe("EnvironmentSecurity", () => {
  it("draws a bar of its share of the answer's scale, in true proportions", async () => {
    renderWithRouter(
      <EnvironmentSecurity
        status={{
          state: "data",
          counts: TESTBED_COUNTS,
          secrets: TESTBED_SECRETS,
          secretsTruncated: false,
          lastUpload: "2026-12-09T10:42:50Z",
        }}
        params={PARAMS}
        // The largest total of the answer is twice the total of this Environment.
        scaleMax={2 * totalOf(TESTBED_COUNTS)}
      />
    );

    const bar = (await screen.findByRole("link")).querySelector<HTMLElement>('div[style*="width"]');
    expect(bar).toHaveStyle({ width: "50%" });
    const parts = Array.from(bar?.children ?? []) as HTMLElement[];
    expect(parts.map((part) => part.style.flexGrow)).toEqual(
      DEFECTDOJO_SEVERITIES.map((severity) => String(TESTBED_COUNTS[severity]))
    );
  });
});
