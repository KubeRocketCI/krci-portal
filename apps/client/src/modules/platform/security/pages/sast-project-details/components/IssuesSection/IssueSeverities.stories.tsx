import type { IssueComponent, IssueSeverity, SonarQubeIssue } from "@my-project/shared";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { withAppProviders } from "@sb/index";
import { expect } from "storybook/test";
import { DataTable } from "@/core/components/Table";
import { tokenColors } from "@/modules/platform/security/components/shared/__fixtures__/tokenColors";
import { useIssuesColumns } from "../../hooks/useIssuesColumns";
import { IssueDetailContent } from "./IssueDetailContent";
import { IssueFilters } from "./IssueFilters";

const COMPONENTS: IssueComponent[] = [{ key: "payments-api:src/handlers/pay.go", path: "src/handlers/pay.go" }];

const issue = (severity: IssueSeverity, type: SonarQubeIssue["type"], line: number): SonarQubeIssue => ({
  key: `AYx-${severity}`,
  component: COMPONENTS[0].key,
  project: "payments-api",
  rule: `go:S${line}`,
  message: `A ${severity.toLowerCase()} ${type.toLowerCase().replace("_", " ")} in the payment handler`,
  line,
  severity,
  type,
  status: "OPEN",
  effort: "15min",
  creationDate: "2026-12-01T10:52:00+0000",
});

/** One open issue per Sonar severity. */
const ISSUES: SonarQubeIssue[] = [
  issue("BLOCKER", "VULNERABILITY", 2068),
  issue("CRITICAL", "BUG", 1143),
  issue("MAJOR", "CODE_SMELL", 1192),
  issue("MINOR", "CODE_SMELL", 117),
  issue("INFO", "CODE_SMELL", 1135),
];

function IssuesTable() {
  const columns = useIssuesColumns(COMPONENTS);
  return (
    <DataTable<SonarQubeIssue>
      id="sb-sonar-issue-severities"
      data={ISSUES}
      columns={columns}
      pagination={{ show: false }}
      slots={{
        header: {
          component: <IssueFilters severities={["BLOCKER", "MAJOR"]} onSeveritiesChange={() => undefined} />,
        },
      }}
    />
  );
}

const meta = {
  title: "Security/Sonar issue severities",
  decorators: [withAppProviders()],
  // axe fails the issue type badge, core Badge `destructive`, and the primary blue of the filter and line numbers.
  parameters: { layout: "fullscreen", a11y: { test: "todo" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The issues list with the severity filter, Blocker and Major selected. */
export const IssuesList: Story = {
  render: () => <IssuesTable />,
  play: async ({ canvasElement }) => {
    const badges = [...canvasElement.querySelectorAll<HTMLElement>("[data-slot='badge']")];
    for (const [severity, token] of [
      ["BLOCKER", "critical"],
      ["CRITICAL", "critical"],
      ["MAJOR", "high"],
      ["MINOR", "medium"],
      ["INFO", "low"],
    ] as const) {
      const chip = badges.find((badge) => badge.textContent === severity) as HTMLElement;
      const expected = tokenColors(canvasElement, `bg-severity-${token}-soft text-severity-${token}-soft-foreground`);
      await expect(getComputedStyle(chip).backgroundColor).toBe(expected.backgroundColor);
      await expect(getComputedStyle(chip).color).toBe(expected.color);
    }
  },
};

/** The expanded row of a Blocker and of a Minor issue. */
export const IssueDetail: Story = {
  render: () => (
    <div className="bg-card text-card-foreground space-y-6 rounded-lg border p-5">
      {(["BLOCKER", "MINOR"] as const).map((severity) => (
        <IssueDetailContent
          key={severity}
          issue={ISSUES.find((issue) => issue.severity === severity) as SonarQubeIssue}
          components={COMPONENTS}
        />
      ))}
    </div>
  ),
};
