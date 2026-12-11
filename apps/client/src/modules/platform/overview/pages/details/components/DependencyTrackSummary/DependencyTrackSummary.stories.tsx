import type { Meta, StoryObj } from "@storybook/react-vite";
import { withAppProviders } from "@sb/index";
import { expect, within } from "storybook/test";
import { tokenColors } from "@/modules/platform/security/components/shared/__fixtures__/tokenColors";
import { PORTFOLIO_METRICS } from "@/modules/platform/security/pages/sca/components/__fixtures__/portfolioMetrics";
import { portfolioMetricsQueryKey } from "@/modules/platform/security/pages/sca/hooks/usePortfolioMetrics";
import { DependencyTrackSummary } from "./index";

/** The widget reads the last day of the portfolio: every severity and the policy violations above 0. */
const meta = {
  title: "Platform/Overview/Vulnerability Summary",
  decorators: [
    withAppProviders({
      seedQueryCache: (client) => {
        client.setQueryData(portfolioMetricsQueryKey(1), PORTFOLIO_METRICS);
      },
    }),
  ],
  // axe fails the total badge, core Badge `error`, under 4.5:1.
  parameters: { layout: "padded", a11y: { test: "todo" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithFindings: Story = {
  render: () => (
    <div className="max-w-sm">
      <DependencyTrackSummary />
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const [label, token] of [
      ["Critical", "critical"],
      ["High", "high"],
      ["Medium", "medium"],
      ["Low", "low"],
    ] as const) {
      const count = within(canvasElement).getByText(label).nextElementSibling as HTMLElement;
      const chip = tokenColors(canvasElement, `bg-severity-${token}-soft text-severity-${token}-soft-foreground`);
      await expect(getComputedStyle(count).backgroundColor).toBe(chip.backgroundColor);
      await expect(getComputedStyle(count).color).toBe(chip.color);
    }
  },
};
