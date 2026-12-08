import { DEFECTDOJO_SEVERITIES } from "@my-project/shared";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { cn } from "@/core/utils/classname";
import { NoFindingsBadge } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { CLEAN_BADGE_CLASSES, getSeverityBadgeClasses } from "@/modules/platform/security/constants/severity";
import { SeverityBadge } from "../SeverityBadge";
import { SeverityCountBadge } from "../SeverityCountBadge";

const FILLS = [
  { name: "Critical", classes: "bg-severity-critical text-severity-critical-foreground" },
  { name: "High", classes: "bg-severity-high text-severity-high-foreground" },
  { name: "Medium", classes: "bg-severity-medium text-severity-medium-foreground" },
  { name: "Low", classes: "bg-severity-low text-severity-low-foreground" },
  { name: "Info", classes: "bg-severity-info text-severity-info-foreground" },
];

const TINTED = [
  ...DEFECTDOJO_SEVERITIES.map((name) => ({ name, classes: getSeverityBadgeClasses(name) })),
  { name: "Clean", classes: CLEAN_BADGE_CLASSES },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </section>
  );
}

// The swatches sit on `bg-card`, the surface the palette was validated on.
function Surface({ children }: { children: ReactNode }) {
  return <div className="bg-card text-card-foreground flex flex-col gap-6 rounded-lg border p-6">{children}</div>;
}

const meta = {
  title: "Security/Palette",
  parameters: { layout: "padded", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fills: Story = {
  render: () => (
    <Surface>
      <Section title="Fills with the label printed on them">
        {FILLS.map(({ name, classes }) => (
          <span
            key={name}
            className={cn("inline-flex h-10 w-28 items-center justify-center rounded-md text-sm font-medium", classes)}
          >
            {name}
          </span>
        ))}
      </Section>
    </Surface>
  ),
};

export const Chips: Story = {
  render: () => (
    <Surface>
      <Section title="Tinted chips: background, text and hairline">
        {TINTED.map(({ name, classes }) => (
          <span
            key={name}
            className={cn("rounded-full border px-3 py-1 text-xs font-medium", classes.combined, classes.border)}
          >
            {name}
          </span>
        ))}
      </Section>
      <Section title="Severity badges">
        {DEFECTDOJO_SEVERITIES.map((severity) => (
          <SeverityBadge key={severity} severity={severity} />
        ))}
      </Section>
      <Section title="Severity counts">
        {DEFECTDOJO_SEVERITIES.map((severity) => (
          <SeverityCountBadge key={severity} severity={severity} count={12} ariaLabel={`12 ${severity}`} />
        ))}
      </Section>
      <Section title="Clean">
        <NoFindingsBadge />
      </Section>
    </Surface>
  ),
};
