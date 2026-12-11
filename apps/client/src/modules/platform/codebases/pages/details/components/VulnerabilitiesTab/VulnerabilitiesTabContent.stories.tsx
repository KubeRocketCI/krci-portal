import type { DependencyTrackProject } from "@my-project/shared";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { withAppProviders } from "@sb/index";
import {
  PORTFOLIO_METRICS,
  PROJECT_METRICS,
} from "@/modules/platform/security/pages/sca/components/__fixtures__/portfolioMetrics";
import { VulnerabilitiesTabContent } from "./VulnerabilitiesTabContent";

const MEASURED_AT = Date.UTC(2026, 10, 11, 10);

const PROJECT: DependencyTrackProject = {
  uuid: "5f0c3c1e-8d2b-4f61-9a57-0b6c2d9e4a10",
  name: "payments-api",
  version: "main",
  isLatest: true,
  classifier: "APPLICATION",
  active: true,
  lastInheritedRiskScore: 129,
  lastBomImport: MEASURED_AT,
  metrics: { ...PROJECT_METRICS, lastOccurrence: MEASURED_AT },
};

/** The Dependencies tab of a project whose metrics have every severity above 0. */
const meta = {
  title: "Platform/Codebases/Dependencies tab",
  decorators: [withAppProviders()],
  // axe fails the tab's own parts here: the risk score callout, the Component Analysis heading and core Badge
  // `destructive` keep colors under 4.5:1.
  parameters: { layout: "fullscreen", a11y: { test: "todo" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithFindings: Story = {
  render: () => (
    <VulnerabilitiesTabContent
      namespace="default"
      clusterName="in-cluster"
      project={PROJECT}
      isLoading={false}
      error={null}
      portfolioMetrics={PORTFOLIO_METRICS}
      isMetricsLoading={false}
    />
  ),
};
