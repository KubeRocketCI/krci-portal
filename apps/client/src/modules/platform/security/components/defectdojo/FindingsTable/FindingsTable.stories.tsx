// The table of the findings of a list or a scan, as the stories of the Vulnerabilities page record it. Without
// `vulnerabilityLevel` an id is the link to DefectDojo and there is no icon column; with it an id of an active finding is
// the link to the list of that level, and the DefectDojo icon column stays.
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { withAppProviders } from "@sb/index";
import type { ScanFinding } from "@my-project/shared";
import { recordedPage, type ListScenario } from "@/modules/platform/security/pages/vulnerabilities/__fixtures__/seed";
import { FindingsTable } from ".";

// The cell that holds the value of a finding must show it whole: a clamped or clipped cell has more to scroll than to show.
async function expectNoValueCut(canvasElement: HTMLElement) {
  const cut = [...canvasElement.querySelectorAll<HTMLElement>("td, td *")].filter(
    (element) => element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth
  );
  await expect(cut.map((element) => element.textContent)).toEqual([]);
}

function recordedFindings(scenario: ListScenario = "runtimeDefault") {
  const { output } = recordedPage(scenario).list;
  if (output.state !== "data") {
    throw new Error("The recording holds no page of findings");
  }
  return output.findings;
}

/** An id and a rule longer than the narrow cells hold on one line. */
function longValues(): ScanFinding[] {
  const [image] = recordedFindings();
  const [code] = recordedFindings("codeDefault");
  return [
    { ...image, vulnerabilityIds: ["CVE-2026-1078912345"], title: "CVE-2026-1078912345 Libcrypto3 3.3.1-r0" },
    {
      ...code,
      title:
        "Hard Coded Uncovered a GitHub Personal Access Token, Potentially Leading to Unauthorized Repository Access",
    },
  ];
}

const meta = {
  title: "Platform/Security/Findings table",
  component: FindingsTable,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  decorators: [withAppProviders()],
  args: { findings: recordedFindings().slice(0, 4), level: "image", caption: "Findings" },
} satisfies Meta<typeof FindingsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

const headersOf = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByRole("columnheader")
    .map((header) => header.textContent);

export const Plain: Story = {
  play: async ({ canvasElement }) => {
    await expect(headersOf(canvasElement)).toEqual(["Severity", "Vulnerability", "Component", "Fix"]);
  },
};

export const IdsLinkToTheList: Story = {
  args: { vulnerabilityLevel: "image" },
  play: async ({ canvasElement, args }) => {
    await expect(headersOf(canvasElement)).toEqual(["Severity", "Vulnerability", "Component", "Fix", "DefectDojo"]);

    const [first] = args.findings;
    const link = within(canvasElement).getAllByRole("link", { name: first.vulnerabilityIds[0] })[0];
    await expect(link).toHaveAttribute("href", expect.stringContaining("level=image"));
    await expect(link).toHaveAttribute("href", expect.stringContaining(`search=${first.vulnerabilityIds[0]}`));
  },
};

/** Narrower than the cells hold the id and the rule on one line. */
const narrow: Decorator = (Story) => (
  <div style={{ width: 560 }}>
    <Story />
  </div>
);

export const LongIdWraps: Story = {
  args: { findings: longValues().slice(0, 1) },
  decorators: [narrow],
  play: async ({ canvasElement }) => {
    await expectNoValueCut(canvasElement);
  },
};

export const LongRuleWraps: Story = {
  args: { findings: longValues().slice(1), level: "code" },
  decorators: [narrow],
  play: async ({ canvasElement }) => {
    await expectNoValueCut(canvasElement);
  },
};
