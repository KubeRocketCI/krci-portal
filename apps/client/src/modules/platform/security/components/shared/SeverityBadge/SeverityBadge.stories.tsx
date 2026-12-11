import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { tokenColors } from "../__fixtures__/tokenColors";
import { SeverityBadge } from "./index";

/** The four levels and the three values that take the Info colors, with the token each takes. */
const SEVERITIES = [
  ["CRITICAL", "critical"],
  ["HIGH", "high"],
  ["MEDIUM", "medium"],
  ["LOW", "low"],
  ["INFO", "info"],
  ["UNKNOWN", "info"],
  ["UNASSIGNED", "info"],
] as const;

const meta = {
  title: "Security/Severity badge",
  parameters: { layout: "padded", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Variants: Story = {
  render: () => (
    <div className="bg-card text-card-foreground flex flex-col gap-5 rounded-lg border p-6">
      {(["default", "solid"] as const).map((variant) => (
        <section key={variant} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">{variant}</h2>
          <div className="flex flex-wrap items-center gap-3" data-testid={`badges-${variant}`}>
            {SEVERITIES.map(([severity]) => (
              <SeverityBadge key={severity} severity={severity} variant={variant} count={12} showCount />
            ))}
          </div>
        </section>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const solid = [...within(canvasElement).getByTestId("badges-solid").children] as HTMLElement[];
    for (const [index, [, token]] of SEVERITIES.entries()) {
      const { color, backgroundColor } = getComputedStyle(solid[index]);
      await expect(backgroundColor).toBe(tokenColors(canvasElement, `bg-severity-${token}`).backgroundColor);
      await expect(color).toBe(tokenColors(canvasElement, `text-severity-${token}-foreground`).color);
    }
  },
};
