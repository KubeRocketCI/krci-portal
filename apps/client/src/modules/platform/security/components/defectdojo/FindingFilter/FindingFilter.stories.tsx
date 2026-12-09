// The bar over the scope and the projects recorded on the testbed (see the Vulnerabilities fixtures). The layout
// stories set the width of the bar itself, not of the window.
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { FINDING_SEARCH_MAX_LENGTH } from "@my-project/shared";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { withAppProviders } from "@sb/index";
import { recordedPage, TESTBED_NAMESPACE } from "@/modules/platform/security/pages/vulnerabilities/__fixtures__/seed";
import { SecretFilter, VulnerabilityFilter } from "../__fixtures__/filterWrappers";
import {
  ALL_STATE_LABELS,
  PROJECT_BAR_LABELS,
  RUNTIME_BAR_LABELS,
  SECRET_BAR_LABELS,
  barControl,
  barLabels,
  expectBarTooltip,
  expectClear,
  optionNames,
  pickOption,
  urlSearch,
} from "../__fixtures__/plays";
import { seedFilterData } from "../__fixtures__/seedFilters";
import { FindingFilter } from ".";
import { FINDING_FILTER_CONTROLS, SECRET_CONTROLS, VULNERABILITY_CONTROLS } from "./constants";
import type { FindingFilterKind } from "./types";

const meta = {
  title: "Platform/Security/Filter bar",
  component: FindingFilter,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { filterControls: VULNERABILITY_CONTROLS.runtime, installationNamespace: TESTBED_NAMESPACE },
} satisfies Meta<typeof FindingFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

const { level, namespace, codebase, severity, state } = FINDING_FILTER_CONTROLS;

/** A list that shows both scopes: the Namespace and the Project are both in the bar. */
const BOTH_SCOPES_CONTROLS = [level, namespace, codebase, severity, state];
const BOTH_SCOPES_LABELS = ["Level", "Namespace", "Project", "Severity", "State"];

// The recorded scope has two Stage clusters, so a place reads "cluster / namespace".
const DEV_NAMESPACE_OPTION = "in-cluster / krci-demo-dev (demo / dev)";

const seededBar = (kind: FindingFilterKind, initialUrl = "/", extraCodebases: string[] = []) => {
  const { scope, codebases } = recordedPage("runtimeDefault");
  return withAppProviders({
    seedQueryCache: (queryClient) =>
      seedFilterData(queryClient, {
        namespace: TESTBED_NAMESPACE,
        scope,
        codebases: [...codebases, ...extraCodebases],
      }),
    initialUrl,
    contentWrapper: kind === "secrets" ? SecretFilter : VulnerabilityFilter,
  });
};

/** The width of the bar: the decorator listed first is the innermost, inside the padding of the providers. */
const barWidth =
  (width: number): Decorator =>
  (Story) => (
    <div style={{ width }}>
      <Story />
    </div>
  );

const cellOf = (control: HTMLElement): HTMLElement => {
  const cell = control.closest<HTMLElement>("[class*='col-span']");
  if (!cell) {
    throw new Error("A control of the bar sits in no column");
  }
  return cell;
};

/** The cells of the bar by row, in reading order, with their widths. */
function layoutOf(canvasElement: HTMLElement, labels: string[]) {
  const canvas = within(canvasElement);
  const cells = labels.map((label) => cellOf(barControl(canvas, label)));
  const clear = canvas.queryByRole("button", { name: "Clear" });
  if (clear) {
    cells.push(cellOf(clear));
  }
  const rows = new Map<number, number[]>();
  for (const cell of cells) {
    const { top, width } = cell.getBoundingClientRect();
    rows.set(Math.round(top), [...(rows.get(Math.round(top)) ?? []), width]);
  }
  return [...rows.entries()].sort(([a], [b]) => a - b).map(([, widths]) => widths);
}

export const VulnerabilitiesRuntime: Story = {
  decorators: [seededBar("vulnerabilities")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(barLabels(canvasElement)).toEqual(RUNTIME_BAR_LABELS);
    await expect(barControl(canvas, "Level")).toHaveTextContent("Runtime");
    await expect(await optionNames(canvasElement, "Level")).toEqual(["Code", "Image", "Runtime"]);
    await expectClear(canvas, false);

    await expect(barControl(canvas, "Search")).toHaveAttribute("maxlength", String(FINDING_SEARCH_MAX_LENGTH));
    await expectBarTooltip(canvasElement, "Search", "Matches the CVE id and the component name.");
  },
};

export const VulnerabilitiesImage: Story = {
  args: { filterControls: VULNERABILITY_CONTROLS.image },
  decorators: [seededBar("vulnerabilities", "/?level=image")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(barLabels(canvasElement)).toEqual(PROJECT_BAR_LABELS);
    await expect(barControl(canvas, "Level")).toHaveTextContent("Image");
    await expect(barControl(canvas, "Project")).toHaveTextContent("Select project");
    await expect(await optionNames(canvasElement, "Project")).toContain("test-go-app");
    await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);
    await expectClear(canvas, true);
    await expectBarTooltip(canvasElement, "Search", "Matches the CVE id and the component name.");
  },
};

// At Code the title of a finding is a rule id: the Search says so.
export const VulnerabilitiesCode: Story = {
  args: { filterControls: VULNERABILITY_CONTROLS.code },
  decorators: [seededBar("vulnerabilities", "/?level=code")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(barLabels(canvasElement)).toEqual(PROJECT_BAR_LABELS);
    await expect(barControl(canvas, "Level")).toHaveTextContent("Code");
    await expectBarTooltip(canvasElement, "Search", "Matches the rule id.");
  },
};

export const ExposedSecretsBar: Story = {
  args: { filterControls: SECRET_CONTROLS },
  decorators: [seededBar("secrets")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(barLabels(canvasElement)).toEqual(SECRET_BAR_LABELS);
    await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);
    await expectClear(canvas, false);
  },
};

export const FilledWithClear: Story = {
  decorators: [seededBar("vulnerabilities", "/?search=stdlib&state=falsePositive&namespace=krci-demo-dev")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(barControl(canvas, "Search")).toHaveValue("stdlib");
    await expect(barControl(canvas, "State")).toHaveTextContent("False positive");
    await expect(barControl(canvas, "Namespace")).toHaveTextContent(DEV_NAMESPACE_OPTION);
    await expectClear(canvas, true);

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(barControl(canvas, "Search")).toHaveValue("");
    await expect(barControl(canvas, "State")).toHaveTextContent("Active");
    await expect(barControl(canvas, "Namespace")).toHaveTextContent("Select namespace");
    await expectClear(canvas, false);
  },
};

// A severity pressed on a tile and a scan chosen by a tile have no control in the bar: Clear is how they go.
export const ClearWhileSeverityAndScanAreSet: Story = {
  args: { filterControls: VULNERABILITY_CONTROLS.image },
  decorators: [seededBar("vulnerabilities", "/?level=image&severity=High&scanner=Trivy%20Scan")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(barLabels(canvasElement)).toEqual(PROJECT_BAR_LABELS);
    await expect(canvas.queryByRole("combobox", { name: "Severity" })).not.toBeInTheDocument();
    await expectClear(canvas, true);

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expectClear(canvas, false);
    await waitFor(() => expect(urlSearch(canvas)).not.toHaveProperty("scanner"));
    await expect(urlSearch(canvas)).not.toHaveProperty("severity");
  },
};

// A Search of spaces filters nothing, so it is no Search: the box stays empty and Clear stays away.
export const SearchOfSpaces: Story = {
  decorators: [seededBar("vulnerabilities")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = barControl(canvas, "Search");

    await userEvent.type(search, " ");
    await expect(search).toHaveValue("");
    await expectClear(canvas, false);

    // A text that ends in a space stays as it is typed.
    await userEvent.type(search, "libc ");
    await expect(search).toHaveValue("libc ");
    await expectClear(canvas, true);
    await waitFor(() => expect(urlSearch(canvas)).toEqual({ search: "libc " }));
  },
};

export const SearchOfSpacesInLink: Story = {
  decorators: [seededBar("vulnerabilities", "/?search=%20")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(barControl(canvas, "Search")).toHaveValue("");
    await expectClear(canvas, false);
  },
};

export const LevelToCodeClearsNamespace: Story = {
  decorators: [seededBar("vulnerabilities")],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await pickOption(canvasElement, "Namespace", DEV_NAMESPACE_OPTION);
    await expect(barControl(canvas, "Namespace")).toHaveTextContent(DEV_NAMESPACE_OPTION);

    await pickOption(canvasElement, "Level", "Code");
    await expect(barControl(canvas, "Level")).toHaveTextContent("Code");
    await expect(barControl(canvas, "Namespace")).toHaveTextContent("Select namespace");
    await expectClear(canvas, true);

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(barControl(canvas, "Level")).toHaveTextContent("Runtime");
    await expectClear(canvas, false);
  },
};

/** A control never gets less: a placeholder is not cut and its chevron stays. */
const MIN_CONTROL_WIDTH = 170;

/** The width of a cell of `span` columns in the 12-column grid of a bar of this width. */
const cellWidthOf = (grid: HTMLElement, width: number, span: number): number => {
  const gap = parseFloat(getComputedStyle(grid).columnGap);
  return ((width - 11 * gap) / 12) * span + (span - 1) * gap;
};

/** A place with an Environment, which reads as a label of 39 characters, and so sets Clear. */
const PLACE_URL = "/?namespace=krci-demo-dev&cluster=%5B%22in-cluster%22%5D";

/** A project whose name is longer than any cell of the bar. */
const LONG_PROJECT = "a-project-with-a-name-longer-than-any-cell-of-the-filter-bar";
const PROJECT_URL = `/?level=image&codebase=${LONG_PROJECT}`;

interface LayoutExpectation {
  /** The cells in each row, and the columns each one takes, in reading order. */
  rows: number[];
  spans: number[];
  /** The width of every control but Clear: at least `min`, at most `max`. */
  controls?: { min: number; max?: number };
  /** The projects the bar lists besides the recorded ones. */
  codebases?: string[];
}

/**
 * The controls of a list that shows both scopes, and Clear once a value is set, at the width of a bar: how many cells
 * sit in each row and the columns each one takes, in reading order. With a place picked, the Namespace shows a long
 * label: every control stays in its cell, so the label is cut and its chevron is not.
 */
function layoutStory(width: number, url: string, expected: LayoutExpectation): Story {
  const controls: NonNullable<LayoutExpectation["controls"]> = expected.controls ?? { min: MIN_CONTROL_WIDTH };

  return {
    args: { filterControls: BOTH_SCOPES_CONTROLS },
    decorators: [barWidth(width), seededBar("vulnerabilities", url, expected.codebases)],
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const bar = canvasElement.querySelector<HTMLElement>(".\\@container");
      await expect(Math.round(bar?.getBoundingClientRect().width ?? 0)).toBe(width);

      const rows = layoutOf(canvasElement, BOTH_SCOPES_LABELS);
      await expect(rows.map((row) => row.length)).toEqual(expected.rows);
      for (const [index, cellWidth] of rows.flat().entries()) {
        await expect(cellWidth).toBeCloseTo(
          cellWidthOf(bar!.firstElementChild as HTMLElement, width, expected.spans[index]),
          0
        );
        // Clear, the last cell when it shows, is the one control that may be narrower.
        if (index < BOTH_SCOPES_LABELS.length) {
          await expect(cellWidth).toBeGreaterThanOrEqual(controls.min);
          if (controls.max !== undefined) {
            await expect(cellWidth).toBeLessThanOrEqual(controls.max);
          }
        }
      }

      for (const label of BOTH_SCOPES_LABELS) {
        const control = barControl(canvas, label).getBoundingClientRect();
        const cell = cellOf(barControl(canvas, label)).getBoundingClientRect();
        await expect(control.left).toBeGreaterThanOrEqual(cell.left - 0.5);
        await expect(control.right).toBeLessThanOrEqual(cell.right + 0.5);
      }
      if (url === PLACE_URL) {
        await expect(barControl(canvas, "Namespace")).toHaveTextContent(DEV_NAMESPACE_OPTION);
      }
      if (url === PROJECT_URL) {
        await expect(barControl(canvas, "Project")).toHaveTextContent(LONG_PROJECT);
      }
    },
  };
}

// 40 rem is 640 px and 70 rem is 1120 px of the bar: each story sits on one side of a switch.
export const TwoPerRowBelow640: Story = layoutStory(639, "/", { rows: [2, 2, 1], spans: [6, 6, 6, 6, 6] });
export const ThreePerRowFrom640: Story = layoutStory(640, "/", { rows: [3, 2], spans: [4, 4, 4, 4, 4] });
export const ThreePerRowBelow1120: Story = layoutStory(1119, "/", { rows: [3, 2], spans: [4, 4, 4, 4, 4] });
export const OneRowFrom1120: Story = layoutStory(1120, "/", { rows: [5], spans: [2, 2, 2, 2, 2] });

// The bar of the Findings Overview is these five controls. Its bar is as wide as the page: 842 px in a
// 1146 px window, 976 px in a 1280 px one, and 1136, 1616 and 3134 px at 1440, 1920 and 3440 px, as measured on the
// lane (the bar of the two lists is the same width).
const THREE_PER_ROW = [4, 4, 4, 4, 4];
const ONE_ROW = [2, 2, 2, 2, 2];
export const OverviewAt1146: Story = layoutStory(842, "/", {
  rows: [3, 2],
  spans: THREE_PER_ROW,
  controls: { min: 250, max: 290 },
});
export const OverviewAt1280: Story = layoutStory(976, "/", {
  rows: [3, 2],
  spans: THREE_PER_ROW,
  controls: { min: 300 },
});
export const OverviewAt1440: Story = layoutStory(1136, "/", { rows: [5], spans: ONE_ROW });
export const OverviewAt1920: Story = layoutStory(1616, "/", { rows: [5], spans: ONE_ROW });
export const OverviewAt3440: Story = layoutStory(3134, "/", { rows: [5], spans: ONE_ROW });

// Clear is a control of its own: the sixth, in the second row of three, or the last of one row.
const CLEAR_ROWS_OF_THREE = { rows: [3, 3], spans: [4, 4, 4, 4, 4, 4] };
const CLEAR_ONE_ROW = { rows: [6], spans: [2, 2, 2, 2, 2, 1] };
export const ThreePerRowWithClear: Story = layoutStory(842, PLACE_URL, {
  ...CLEAR_ROWS_OF_THREE,
  controls: { min: 250, max: 290 },
});
export const OverviewAt1280WithClear: Story = layoutStory(976, PLACE_URL, {
  ...CLEAR_ROWS_OF_THREE,
  controls: { min: 300 },
});
export const OneRowWithClear: Story = layoutStory(1200, PLACE_URL, CLEAR_ONE_ROW);
export const OverviewAt1440WithClear: Story = layoutStory(1136, PLACE_URL, CLEAR_ONE_ROW);
export const OverviewAt1920WithClear: Story = layoutStory(1616, PLACE_URL, CLEAR_ONE_ROW);
export const OverviewAt3440WithClear: Story = layoutStory(3134, PLACE_URL, CLEAR_ONE_ROW);

// A long place label in the narrowest and the widest cells of each layout.
export const LongPlaceFrom640: Story = layoutStory(640, PLACE_URL, CLEAR_ROWS_OF_THREE);
export const LongPlaceFrom1120: Story = layoutStory(1120, PLACE_URL, CLEAR_ONE_ROW);
export const LongPlaceAt1920: Story = layoutStory(1920, PLACE_URL, CLEAR_ONE_ROW);
// The Project is a combobox of the same field: a long name is cut in its cell too.
export const LongProjectFrom1120: Story = layoutStory(1120, PROJECT_URL, {
  ...CLEAR_ONE_ROW,
  codebases: [LONG_PROJECT],
});
