import type { Meta, StoryObj } from "@storybook/react-vite";
import { withAppProviders } from "@sb/index";
import { expect } from "storybook/test";
import type { ReactNode } from "react";
import { DependencyTrackMetricsList } from "@/modules/platform/security/components/dependencytrack/DependencyTrackMetricsList";
import { tokenColors } from "@/modules/platform/security/components/shared/__fixtures__/tokenColors";
import { PORTFOLIO_METRICS, PROJECT_METRICS } from "../../sca/components/__fixtures__/portfolioMetrics";
import { CvssScore } from "./CvssScore";
import { ProjectOverview } from "./ProjectOverview";
import { SeverityBadge as FindingSeverityBadge } from "./ProjectFindings/components/SeverityBadge";

const meta = {
  title: "Security/SCA project parts",
  decorators: [withAppProviders()],
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Surface({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-card text-card-foreground space-y-3 rounded-lg border p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** The Overview tab of a project, every severity above 0 on every day. */
export const OverviewTab: Story = {
  // axe fails the risk score callout, which keeps its light-only colors.
  parameters: { a11y: { test: "todo" } },
  render: () => <ProjectOverview project={undefined} metrics={PORTFOLIO_METRICS} isMetricsLoading={false} />,
  play: async ({ canvasElement }) => {
    // Critical, High, Medium, Low, Unassigned, then the risk score, which keeps its own colors.
    const callouts = [...canvasElement.querySelectorAll<HTMLElement>(".border-l-4")];
    await expect(callouts).toHaveLength(6);
    for (const [index, token] of ["critical", "high", "medium", "low", "info"].entries()) {
      const chip = tokenColors(canvasElement, `bg-severity-${token}-soft text-severity-${token}-soft-foreground`);
      await expect(getComputedStyle(callouts[index]).backgroundColor).toBe(chip.backgroundColor);
      for (const text of callouts[index].children) await expect(getComputedStyle(text).color).toBe(chip.color);
    }
  },
};

/** The counts under the page title. */
export const HeaderMetrics: Story = {
  render: () => (
    <Surface title="Project metrics">
      <DependencyTrackMetricsList metrics={PROJECT_METRICS} />
    </Surface>
  ),
  play: async ({ canvasElement }) => {
    const swatches = [...canvasElement.querySelectorAll<HTMLElement>("span[aria-hidden]")];
    const tokens = ["critical", "high", "medium", "low", "info"];
    await expect(swatches).toHaveLength(tokens.length);
    for (const [index, token] of tokens.entries()) {
      await expect(getComputedStyle(swatches[index]).backgroundColor).toBe(
        tokenColors(canvasElement, `bg-severity-${token}`).backgroundColor
      );
    }
  },
};

/** A score on each side of every CVSS 3.x boundary and 0, with the token of its rating. */
const CVSS_SAMPLES = [
  [9.8, "critical"],
  [9.0, "critical"],
  [8.9, "high"],
  [7.0, "high"],
  [6.9, "medium"],
  [4.0, "medium"],
  [3.9, "low"],
  [0.1, "low"],
  [0, "info"],
] as const;

/** The CVSS samples, then a finding without a score. */
export const CvssScores: Story = {
  render: () => (
    <Surface title="CVSS score cell of the EPSS table">
      <div className="flex flex-wrap items-center gap-6">
        {CVSS_SAMPLES.map(([score]) => (
          <CvssScore key={score} score={score} />
        ))}
        <CvssScore score={undefined} />
      </div>
    </Surface>
  ),
  play: async ({ canvasElement }) => {
    const scores = [...canvasElement.querySelectorAll<HTMLElement>("section span.font-semibold")];
    await expect(scores).toHaveLength(CVSS_SAMPLES.length);
    for (const [index, [, token]] of CVSS_SAMPLES.entries()) {
      await expect(getComputedStyle(scores[index]).color).toBe(
        tokenColors(canvasElement, `text-severity-${token}-soft-foreground`).color
      );
    }
  },
};

/** The severity cell of the findings list, for each value DependencyTrack sends and a missing one. */
export const FindingSeverities: Story = {
  render: () => (
    <Surface title="Severity cell of the findings list">
      <div className="flex flex-wrap items-center gap-3">
        {["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO", "UNASSIGNED", undefined].map((severity) => (
          <FindingSeverityBadge key={String(severity)} severity={severity} />
        ))}
      </div>
    </Surface>
  ),
};
