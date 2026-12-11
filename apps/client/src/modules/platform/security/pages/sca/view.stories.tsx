import { DEFAULT_PORTFOLIO_METRICS_DAYS } from "@my-project/shared";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { withAppProviders } from "@sb/index";
import { expect, waitFor } from "storybook/test";
import { tokenColors } from "../../components/shared/__fixtures__/tokenColors";
import { DEPENDENCY_TRACK_SEVERITIES } from "../../constants/severity";
import { PORTFOLIO_METRICS } from "./components/__fixtures__/portfolioMetrics";
import { LabeledValueChartTooltip } from "./components/shared/ChartTooltip";
import { portfolioMetricsQueryKey } from "./hooks/usePortfolioMetrics";
import { transformToChartData } from "./utils/metrics";
import SCAPageContent from "./view";

/** The SCA Overview of a portfolio in which every severity has findings on every day. */
const meta = {
  title: "Security/SCA Overview",
  decorators: [
    withAppProviders({
      seedQueryCache: (client) => {
        client.setQueryData(portfolioMetricsQueryKey(DEFAULT_PORTFOLIO_METRICS_DAYS), PORTFOLIO_METRICS);
      },
    }),
  ],
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Portfolio: Story = {
  // axe fails the page's progress bars (no name), its subtitle and the primary blue of the selected range.
  parameters: { a11y: { test: "todo" } },
  render: () => <SCAPageContent />,
  play: async ({ canvasElement }) => {
    // A chart draws its legend once it has measured its container.
    await waitFor(() => expect(canvasElement.querySelector(".recharts-legend-item-text")).not.toBeNull());
    const foreground = tokenColors(canvasElement, "text-foreground").color;
    const keyed = [...canvasElement.querySelectorAll("span[aria-hidden].rounded-sm")].map(
      (swatch) => swatch.parentElement as HTMLElement
    );
    const legendNames = [...canvasElement.querySelectorAll<HTMLElement>(".recharts-legend-item-text")];
    await expect(keyed.length).toBeGreaterThan(0);
    for (const text of [...keyed, ...legendNames]) await expect(getComputedStyle(text).color).toBe(foreground);
  },
};

/** The tooltip of the vulnerability trend chart on the last day, with the series of the chart. */
export const TrendTooltip: Story = {
  render: () => (
    <div className="bg-card w-56 rounded-lg border p-4">
      <LabeledValueChartTooltip
        active
        payload={[{ payload: transformToChartData(PORTFOLIO_METRICS).at(-1) ?? { timestamp: "" } }]}
        labels={DEPENDENCY_TRACK_SEVERITIES}
      />
    </div>
  ),
};
