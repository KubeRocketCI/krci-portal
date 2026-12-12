// Data: answers of the procedures recorded on the testbed (see ../../__fixtures__/seed.ts). The plays read every value
// from the recording and throw when it lacks what they assert: a Runtime finding with a codebase and one without, a
// finding in each triaged list. The recorder enforces findings in the default lists. The stories whose names end in
// Synthetic use data derived from the recording (see ../../__fixtures__/synthetic.ts): the testbed lacks those states.
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  DEFECTDOJO_SEVERITIES,
  PLATFORM_LIST_DEFAULT_PAGE_SIZE,
  type DefectDojoSeverity,
  type PlatformFinding,
} from "@my-project/shared";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import { formatCount } from "@/core/utils/format/count";
import { RUNTIME_WITHOUT_MITIGATED_NOTE } from "@/modules/platform/security/components/defectdojo/constants";
import { NOT_RUNNING_SENTENCE } from "@/modules/platform/security/components/defectdojo/copy";
import { ruleLabel } from "@/modules/platform/security/components/defectdojo/utils";
import { SecretFilter } from "@/modules/platform/security/components/defectdojo/__fixtures__/filterWrappers";
import { seedFilterData } from "@/modules/platform/security/components/defectdojo/__fixtures__/seedFilters";
import {
  ALL_STATE_LABELS,
  FORBIDDEN_MESSAGE,
  SECRET_BAR_LABELS,
  barControl,
  barLabels,
  bodyRows,
  codebasePath,
  expectBarTooltip,
  expectClear,
  expectNoMatch,
  group,
  optionNames,
  pickOption,
  stagePath,
  tileName,
  urlSearch,
} from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { ROWS_PER_PAGE_LABEL } from "@/core/components/ui/table-pagination";
import { ExposedSecrets } from ".";
import { SECRET_SCAN_TYPE } from "../../utils/counts";
import {
  SYNTHETIC_CODE_TOTAL,
  SYNTHETIC_TRIAGED_COUNTS,
  SYNTHETIC_TRIAGED_TOTAL,
  SYNTHETIC_CORE_COUNTS,
  SYNTHETIC_CORE_TOTAL,
  syntheticCodeSecondPage,
  syntheticCoreVolume,
  syntheticRuntimeClean,
  syntheticRuntimeCleanTriaged,
  syntheticRuntimeNotRunning,
  syntheticTruncatedTriaged,
} from "../../__fixtures__/synthetic";
import {
  recordedList,
  recordedPage,
  recordedUnavailable,
  seedPage,
  TESTBED_NAMESPACE,
  type CodeScenario,
  type RecordedPage,
  type RuntimeScenario,
  type Scenario,
} from "../../__fixtures__/seed";

const meta = {
  title: "Platform/Security/Exposed Secrets",
  component: ExposedSecrets,
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
  args: { search: {}, onSearchChange: fn(), namespace: TESTBED_NAMESPACE, clusterName: "in-cluster" },
} satisfies Meta<typeof ExposedSecrets>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

const CODE_TITLE = "Secrets in source code";
const RUNTIME_TITLE = "Secrets in running containers";
const CODE_CAPTION = "Code · Gitleaks Scan · all branches of the projects in view";
const RUNTIME_CAPTION = "Runtime · Trivy Operator Scan · all containers in view";
const CODE_LINK = "Code vulnerabilities in this scope";
const RUNTIME_LINK = "Runtime vulnerabilities in this scope";
const NO_MATCH = "No findings match the filters.";
const SECRET_TEXT = /fixture-secret-value|\*\*(?:Secret|Match):\*\*/;

/** The page with its lists and reads seeded; `more` seeds the lists a press or a filter moves the page to. */
const seededWith = (page: RecordedPage, initialUrl = "/", ...more: RecordedPage[]) => [
  withAppProviders({
    seedQueryCache: (queryClient) => {
      for (const seeded of [page, ...more]) {
        seedPage(seeded)(queryClient);
      }
    },
    initialUrl,
    contentWrapper: SecretFilter,
  }),
];

const seeded = (scenarios: { code: CodeScenario; runtime: RuntimeScenario | null }, initialUrl = "/") =>
  seededWith(recordedPage(scenarios), initialUrl);

/** The page before its first answer: the bar is there, and nothing was asked of DefectDojo yet. */
const seededBarOnly = () => {
  const { scope, codebases } = recordedPage({ code: "codeDefault", runtime: "runtimeDefault" });
  return withAppProviders({
    seedQueryCache: (queryClient) => seedFilterData(queryClient, { namespace: TESTBED_NAMESPACE, scope, codebases }),
    contentWrapper: SecretFilter,
  });
};

function recordedData(scenario: Scenario) {
  const { output } = recordedList(scenario);
  if (output.state !== "data") {
    throw new Error(`The recording of ${scenario} holds no data`);
  }
  return output;
}

/** The story asserts the empty list: a recording that holds findings must change the story. */
function recordedEmpty(scenario: Scenario): void {
  if (recordedData(scenario).total !== 0) {
    throw new Error(`The recording of ${scenario} holds findings`);
  }
}

function recordedSeverity(scenario: Scenario): DefectDojoSeverity {
  const { severity } = recordedList(scenario).input;
  if (!severity) {
    throw new Error(`The recording of ${scenario} has no severity filter`);
  }
  return severity;
}

function recordedCodebase(scenario: CodeScenario): string {
  const { input } = recordedList(scenario);
  if (input.level !== "code" || !input.codebase) {
    throw new Error(`The recording of ${scenario} has no codebase filter`);
  }
  return input.codebase;
}

function recordedClusters(scenario: RuntimeScenario): string[] {
  const { input } = recordedList(scenario);
  if (input.level !== "runtime" || !input.clusters) {
    throw new Error(`The recording of ${scenario} has no cluster filter`);
  }
  return input.clusters;
}

function recordedWorkloadNamespace(scenario: RuntimeScenario): string {
  const { input } = recordedList(scenario);
  if (input.level !== "runtime" || !input.workloadNamespace) {
    throw new Error(`The recording of ${scenario} has no namespace filter`);
  }
  return input.workloadNamespace;
}

/** The counts of the part a recorded read answers. */
function recordedCounts(page: RecordedPage, level: "code" | "runtime") {
  const scanType = SECRET_SCAN_TYPE[level];
  for (const { output } of page.summaries) {
    const part = output.state === "data" ? output.parts.find((item) => item.scanType === scanType) : undefined;
    if (part?.state === "data") {
      return part.counts;
    }
  }
  throw new Error(`The recording holds no counts of ${level}`);
}

function recordedScope() {
  const { scope } = recordedPage({ code: "codeDefault", runtime: "runtimeDefault" });
  if (scope.state !== "data") {
    throw new Error("The recording of the scope holds no data");
  }
  return scope;
}

function runtimePlace(finding: PlatformFinding) {
  if (finding.place?.level !== "runtime") {
    throw new Error(`The recorded finding ${finding.title} has no Runtime place`);
  }
  return finding.place;
}

function codePlace(finding: PlatformFinding) {
  if (finding.place?.level !== "code") {
    throw new Error(`The recorded finding ${finding.title} has no Code place`);
  }
  return finding.place;
}

/** The label of a place in the Namespace options: the cluster leads when the scope has more than one. */
function namespaceOption(cluster: string, namespace: string): string {
  const scope = recordedScope();
  const place = scope.namespaces.find((item) => item.cluster === cluster && item.namespace === namespace);
  const name = scope.clusters.length > 1 ? `${cluster} / ${namespace}` : namespace;
  return place?.environment ? `${name} (${place.environment.cdPipeline} / ${place.environment.stage})` : name;
}

const defectDojoLink = (finding: PlatformFinding) => `${ruleLabel(finding)} (opens DefectDojo in a new tab)`;

/** A section of the page: its heading names it. */
const section = (canvas: Scope, title: string): Scope => within(canvas.getByRole("region", { name: title }));

const findingsTable = async (list: Scope, caption: string): Promise<Scope> =>
  within(await list.findByRole("table", { name: caption }));

/** The fixtures give each finding its own rule text, so one row holds each link name; `getByRole` throws on a repeat. */
function findingRow(table: Scope, finding: PlatformFinding): Scope {
  const row = table.getByRole("link", { name: defectDojoLink(finding) }).closest("tr");
  if (!row) {
    throw new Error(`No row of ${finding.title}`);
  }
  return within(row);
}

async function expectNoSecretText(canvasElement: HTMLElement): Promise<void> {
  await expect(canvasElement.textContent).not.toMatch(SECRET_TEXT);
}

/** The search a link carries, as the router wrote it: each value is JSON or a plain string. */
function linkSearch(link: HTMLElement): Record<string, unknown> {
  const params = new URL(link.getAttribute("href") ?? "", "http://portal.test").searchParams;
  return Object.fromEntries(
    [...params].map(([key, value]) => {
      try {
        return [key, JSON.parse(value) as unknown];
      } catch {
        return [key, value];
      }
    })
  );
}

/** The width of a tile: the figure of a static tile has no button around it. */
const widthOf = (element: HTMLElement): number => element.getBoundingClientRect().width;

export const Data: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeDefault" }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = recordedPage({ code: "codeDefault", runtime: "runtimeDefault" });
    const lists = [
      { title: CODE_TITLE, data: recordedData("codeDefault") },
      { title: RUNTIME_TITLE, data: recordedData("runtimeDefault") },
    ];

    await expect(await canvas.findAllByRole("heading", { level: 3 })).toHaveLength(lists.length);
    await expect(canvas.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      CODE_TITLE,
      RUNTIME_TITLE,
    ]);

    // The Code section holds one severity: one static tile, which a total would repeat.
    const codeCounts = recordedCounts(page, "code");
    const [only, ...others] = DEFECTDOJO_SEVERITIES.filter((severity) => codeCounts[severity] > 0);
    if (!only || others.length > 0) {
      throw new Error("The recording of the Code scope must hold one severity: the story asserts its static tile");
    }
    const codeTiles = group(canvas, CODE_CAPTION);
    await expect(codeTiles.queryAllByRole("button")).toHaveLength(0);
    await expect(codeTiles.getByText(only)).toBeVisible();
    await expect(codeTiles.getByText(formatCount(codeCounts[only]))).toBeVisible();

    // The Runtime section: the total, and a toggle per severity that has findings.
    const runtimeCounts = recordedCounts(page, "runtime");
    const runtimeTiles = group(canvas, RUNTIME_CAPTION);
    await expect(runtimeTiles.getByText("Active findings")).toBeVisible();
    await expect(runtimeTiles.getByText(formatCount(recordedData("runtimeDefault").total))).toBeVisible();
    for (const severity of DEFECTDOJO_SEVERITIES.filter((item) => runtimeCounts[item] > 0)) {
      await expect(
        runtimeTiles.getByRole("button", { name: tileName(severity, runtimeCounts[severity]) })
      ).toHaveAttribute("aria-pressed", "false");
    }
    for (const severity of DEFECTDOJO_SEVERITIES.filter((item) => runtimeCounts[item] === 0)) {
      await expect(runtimeTiles.queryByRole("button", { name: new RegExp(`^${severity} `) })).not.toBeInTheDocument();
    }

    for (const { title, data } of lists) {
      const list = section(canvas, title);
      const table = await findingsTable(list, title);

      await expect(bodyRows(table)).toHaveLength(data.findings.length);
      for (const name of ["Severity", "Rule", "File : line", "Found in"]) {
        await expect(table.getByRole("columnheader", { name })).toBeVisible();
      }
      for (const name of ["Finding", "Location"]) {
        await expect(table.queryByRole("columnheader", { name })).not.toBeInTheDocument();
      }
      // The Rule cell names the rule: the path the File : line cell shows is not printed twice.
      for (const finding of data.findings) {
        const rule = findingRow(table, finding).getByRole("link", { name: defectDojoLink(finding) });
        if (finding.filePath) {
          await expect(rule.textContent).not.toContain(finding.filePath);
        }
      }
      await expect(list.getByText(`1-${data.findings.length} of ${data.total}`)).toBeVisible();
      await expect(list.getByRole("button", { name: "Previous page" })).toBeDisabled();
      await expect(list.getByRole("button", { name: "Next page" })).toBeDisabled();
      await expect(list.queryByText(/The list holds the/)).not.toBeInTheDocument();
    }

    // The cross-links open the vulnerabilities of the section's level; a severity is page-wide, so neither carries it.
    for (const [title, name, level] of [
      [CODE_TITLE, CODE_LINK, "code"],
      [RUNTIME_TITLE, RUNTIME_LINK, "runtime"],
    ] as const) {
      const link = section(canvas, title).getByRole("link", { name });
      await expect(link.getAttribute("href")).toContain("/vulnerabilities");
      await expect(linkSearch(link)).toEqual({ level });
    }

    await expect(barLabels(canvasElement)).toEqual(SECRET_BAR_LABELS);
    await expect(canvas.queryByRole("combobox", { name: "Severity" })).not.toBeInTheDocument();
    await expect(barControl(canvas, "Namespace")).toHaveTextContent("Select namespace");
    await expect(barControl(canvas, "Project")).toHaveTextContent("Select project");
    await expect(barControl(canvas, "State")).toHaveTextContent("Active");
    await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);
    await expectClear(canvas, false);

    await expectNoSecretText(canvasElement);
  },
};

export const OneSeverityOnly: Story = {
  decorators: seeded({ code: "codeTriaged", runtime: "runtimeTriaged" }, "/?state=falsePositive"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = recordedPage({ code: "codeTriaged", runtime: "runtimeTriaged" });
    const widths: number[] = [];

    for (const [level, caption] of [
      ["code", CODE_CAPTION],
      ["runtime", RUNTIME_CAPTION],
    ] as const) {
      const counts = recordedCounts(page, level);
      const present = DEFECTDOJO_SEVERITIES.filter((severity) => counts[severity] > 0);
      if (present.length !== 1) {
        throw new Error("The recording of the triaged scope must hold one severity in each section");
      }
      const tiles = within(await canvas.findByRole("group", { name: caption }));

      // One severity, none pressed: one static tile, with no total beside it.
      await expect(tiles.queryAllByRole("button")).toHaveLength(0);
      await expect(tiles.queryByText("Active findings")).not.toBeInTheDocument();
      const tile = tiles.getByText(present[0]).closest("div");
      if (!tile) {
        throw new Error("No static tile");
      }
      widths.push(widthOf(tile));
    }

    // The tile is as wide in one section as in the other.
    await expect(Math.abs(widths[0] - widths[1])).toBeLessThan(1);
  },
};

export const FoundIn: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeDefault" }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const codeTable = await findingsTable(section(canvas, CODE_TITLE), CODE_TITLE);
    const runtimeTable = await findingsTable(section(canvas, RUNTIME_TITLE), RUNTIME_TITLE);

    for (const finding of recordedData("codeDefault").findings) {
      const row = findingRow(codeTable, finding);
      const place = codePlace(finding);

      await expect(row.getByText(`${finding.filePath}:${finding.line}`)).toBeVisible();
      await expect(row.getByText(place.branch)).toBeVisible();
      await expect(row.getByRole("link", { name: `Security findings of ${place.codebase}` })).toHaveAttribute(
        "href",
        expect.stringContaining(`${codebasePath(TESTBED_NAMESPACE, place.codebase)}?tab=findings`)
      );
      await expect(row.queryByRole("link", { name: /^Environment / })).not.toBeInTheDocument();
      await expect(row.getByRole("link", { name: defectDojoLink(finding) })).toHaveAttribute("href", finding.url);
    }

    const { findings } = recordedData("runtimeDefault");
    const withCodebase = findings.find((finding) => runtimePlace(finding).codebase !== null);
    const withoutCodebase = findings.find((finding) => runtimePlace(finding).codebase === null);
    if (!withCodebase || !withoutCodebase) {
      throw new Error("The recorded Runtime list needs a finding with a codebase and one without");
    }

    // The Environment that deploys the codebase: both links, the codebase one focused on the Environment.
    const deployedPlace = runtimePlace(withCodebase);
    const { environment, codebase } = deployedPlace;
    if (!environment || !codebase) {
      throw new Error(`The recorded finding ${withCodebase.title} has no Environment or codebase`);
    }
    const deployed = findingRow(runtimeTable, withCodebase);
    await expect(deployed.getByText(`${deployedPlace.cluster} / ${deployedPlace.namespace}`)).toBeVisible();
    await expect(
      deployed.getByText(`${deployedPlace.workload} / ${deployedPlace.container} : ${deployedPlace.version}`)
    ).toBeVisible();
    await expect(
      deployed.getByRole("link", { name: `Environment ${environment.cdPipeline} / ${environment.stage}` })
    ).toHaveAttribute(
      "href",
      expect.stringContaining(stagePath(TESTBED_NAMESPACE, environment.cdPipeline, environment.stage))
    );
    await expect(deployed.getByRole("link", { name: `Security findings of ${codebase}` })).toHaveAttribute(
      "href",
      expect.stringContaining(
        `${codebasePath(TESTBED_NAMESPACE, codebase)}?tab=findings&cdPipeline=${environment.cdPipeline}&stage=${environment.stage}`
      )
    );
    await expect(deployed.getByRole("link", { name: defectDojoLink(withCodebase) })).toHaveAttribute(
      "href",
      withCodebase.url
    );

    // A workload that no Application of a codebase deploys: the Environment link only.
    const unknownEnvironment = runtimePlace(withoutCodebase).environment;
    if (!unknownEnvironment) {
      throw new Error(`The recorded finding ${withoutCodebase.title} has no Environment`);
    }
    const unknown = findingRow(runtimeTable, withoutCodebase);
    await expect(
      unknown.getByRole("link", { name: `Environment ${unknownEnvironment.cdPipeline} / ${unknownEnvironment.stage}` })
    ).toBeVisible();
    await expect(unknown.queryByRole("link", { name: /^Security findings of / })).not.toBeInTheDocument();
    await expect(unknown.getByRole("link", { name: defectDojoLink(withoutCodebase) })).toHaveAttribute(
      "href",
      withoutCodebase.url
    );

    await expectNoSecretText(canvasElement);
  },
};

/** The page after a press of the severity of the recording: the Runtime section lists its row, the Code section none. */
const PRESSED = recordedPage({ code: "codeSeverity", runtime: "runtimeSeverity" });
const UNPRESSED = recordedPage({ code: "codeDefault", runtime: "runtimeDefault" });

async function expectPressedPage(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const severity = recordedSeverity("runtimeSeverity");
  const runtime = recordedData("runtimeSeverity");
  const codeCounts = recordedCounts(UNPRESSED, "code");
  const runtimeCounts = recordedCounts(UNPRESSED, "runtime");
  recordedEmpty("codeSeverity");

  // The Runtime section lists exactly the rows of the severity, and shows its tile pressed.
  const runtimeSection = section(canvas, RUNTIME_TITLE);
  await waitFor(async () =>
    expect(bodyRows(await findingsTable(runtimeSection, RUNTIME_TITLE))).toHaveLength(runtime.findings.length)
  );
  const runtimeTiles = group(canvas, RUNTIME_CAPTION);
  await expect(runtimeTiles.getByRole("button", { name: tileName(severity, runtimeCounts[severity]) })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(runtimeTiles.getByRole("button", { name: "Show all severities" })).toBeVisible();

  // The Code section keeps its tiles, shows the pressed severity as 0, and its list matches nothing.
  const codeTiles = group(canvas, CODE_CAPTION);
  await expect(codeTiles.getByRole("button", { name: tileName(severity, 0) })).toHaveAttribute("aria-pressed", "true");
  for (const other of DEFECTDOJO_SEVERITIES.filter((item) => codeCounts[item] > 0)) {
    await expect(codeTiles.getByRole("button", { name: tileName(other, codeCounts[other]) })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  }
  const codeSection = section(canvas, CODE_TITLE);
  await expectNoMatch(codeSection, NO_MATCH);
  await expect(codeSection.queryByRole("table")).not.toBeInTheDocument();
}

export const PressSeverity: Story = {
  decorators: seededWith(UNPRESSED, "/", PRESSED),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const severity = recordedSeverity("runtimeSeverity");
    const runtimeCounts = recordedCounts(UNPRESSED, "runtime");
    await findingsTable(section(canvas, RUNTIME_TITLE), RUNTIME_TITLE);

    await userEvent.click(
      group(canvas, RUNTIME_CAPTION).getByRole("button", { name: tileName(severity, runtimeCounts[severity]) })
    );
    await waitFor(() => expect(urlSearch(canvas)).toEqual({ severity }));
    await expectPressedPage(canvasElement);

    // The severity is the form's, so the page keys of the pager are not told.
    await expect(args.onSearchChange).not.toHaveBeenCalled();

    await userEvent.click(group(canvas, RUNTIME_CAPTION).getByRole("button", { name: "Show all severities" }));
    await waitFor(() => expect(urlSearch(canvas)).toEqual({}));
    for (const [title, scenario] of [
      [RUNTIME_TITLE, "runtimeDefault"],
      [CODE_TITLE, "codeDefault"],
    ] as const) {
      await waitFor(async () =>
        expect(bodyRows(await findingsTable(section(canvas, title), title))).toHaveLength(
          recordedData(scenario).findings.length
        )
      );
    }
  },
};

export const OpenedWithSeverity: Story = {
  decorators: seededWith(PRESSED, `/?severity=${recordedSeverity("runtimeSeverity")}`, UNPRESSED),
  play: async ({ canvasElement }) => {
    await expectPressedPage(canvasElement);
    await expectNoSecretText(canvasElement);
  },
};

export const CleanSynthetic: Story = {
  decorators: seededWith(syntheticRuntimeClean(), `/?codebase=${recordedCodebase("codeNoActive")}`),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The Code scan has no active finding: recorded. The Runtime list is the default one, emptied: SYNTHETIC.
    recordedEmpty("codeNoActive");
    for (const [title, caption, link] of [
      [CODE_TITLE, CODE_CAPTION, CODE_LINK],
      [RUNTIME_TITLE, RUNTIME_CAPTION, RUNTIME_LINK],
    ] as const) {
      const list = section(canvas, title);

      await expect(await list.findByText("Clean")).toBeVisible();
      await expect(list.getByText(/^No active findings in this scope\. Last upload /)).toBeVisible();
      await expect(list.getByText(caption)).toBeVisible();
      await expect(list.getByRole("link", { name: link })).toBeVisible();
      await expect(list.queryByRole("group")).not.toBeInTheDocument();
      await expect(list.queryByRole("table")).not.toBeInTheDocument();
      await expect(list.queryByRole("combobox", { name: ROWS_PER_PAGE_LABEL })).not.toBeInTheDocument();
    }
  },
};

export const CleanOtherStateSynthetic: Story = {
  decorators: seededWith(
    syntheticRuntimeCleanTriaged(),
    `/?codebase=${recordedCodebase("codeNoTriaged")}&state=falsePositive`
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    recordedEmpty("codeNoTriaged");
    for (const title of [CODE_TITLE, RUNTIME_TITLE]) {
      const list = section(canvas, title);

      await expect(await list.findByText("Clean")).toBeVisible();
      await expect(list.getByText(/^No false positive findings in this scope\./)).toBeVisible();
      await expect(list.queryByRole("table")).not.toBeInTheDocument();
    }
  },
};

export const NoScanData: Story = {
  decorators: seeded(
    { code: "codeNoScanData", runtime: "runtimeNoScanData" },
    `/?codebase=${recordedCodebase("codeNoScanData")}&namespace=${recordedWorkloadNamespace("runtimeNoScanData")}&cluster=${recordedClusters("runtimeNoScanData")[0]}`
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const [title, text, link] of [
      [CODE_TITLE, "The CI security scan has not reported Code findings for the projects in view.", CODE_LINK],
      [
        RUNTIME_TITLE,
        "The security operator has not reported Runtime findings for the namespaces in view.",
        RUNTIME_LINK,
      ],
    ] as const) {
      const list = section(canvas, title);

      await expect(await list.findByText("No scan data")).toBeVisible();
      await expect(list.getByText(text)).toBeVisible();
      // The scope is still one that Vulnerabilities can open.
      await expect(list.getByRole("link", { name: link })).toBeVisible();
      await expect(list.queryByRole("group")).not.toBeInTheDocument();
      await expect(list.queryByRole("table")).not.toBeInTheDocument();
    }

    // A namespace that the scope does not list shows as it was given.
    await expect(barControl(canvas, "Namespace")).toHaveTextContent(recordedWorkloadNamespace("runtimeNoScanData"));
  },
};

export const NotRunningSynthetic: Story = {
  decorators: seededWith(syntheticRuntimeNotRunning()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const runtime = section(canvas, RUNTIME_TITLE);

    await expect(await runtime.findByText("Not running")).toBeVisible();
    await expect(runtime.getByText(NOT_RUNNING_SENTENCE)).toBeVisible();
    await expect(runtime.getByText(RUNTIME_CAPTION)).toBeVisible();
    await expect(runtime.queryByRole("group")).not.toBeInTheDocument();
    await expect(runtime.queryByRole("table")).not.toBeInTheDocument();
    // Nothing to open: the scan has no data of its own.
    await expect(runtime.queryByRole("link", { name: RUNTIME_LINK })).not.toBeInTheDocument();

    await expect(bodyRows(await findingsTable(section(canvas, CODE_TITLE), CODE_TITLE))).toHaveLength(
      recordedData("codeDefault").findings.length
    );
  },
};

export const NoMatch: Story = {
  decorators: seededWith(
    recordedPage({ code: "codeNoMatch", runtime: "runtimeNoMatch" }),
    `/?severity=${recordedSeverity("codeNoMatch")}`,
    UNPRESSED
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const severity = recordedSeverity("codeNoMatch");
    const counts = recordedCounts(UNPRESSED, "runtime");

    // Each recording answers state "data" with total 0: a filter matched no finding.
    recordedEmpty("codeNoMatch");
    recordedEmpty("runtimeNoMatch");
    for (const [title, caption] of [
      [CODE_TITLE, CODE_CAPTION],
      [RUNTIME_TITLE, RUNTIME_CAPTION],
    ] as const) {
      const list = section(canvas, title);
      await expectNoMatch(list, NO_MATCH);
      await expect(list.queryByRole("table")).not.toBeInTheDocument();
      await expect(list.queryByText("No scan data")).not.toBeInTheDocument();
      await expect(list.queryByText(/No active findings/)).not.toBeInTheDocument();
      await expect(list.queryByRole("combobox", { name: ROWS_PER_PAGE_LABEL })).not.toBeInTheDocument();

      // The tiles stay with the counts of the scope, and the severity that matched nothing is a pressed 0.
      await expect(group(list, caption).getByRole("button", { name: tileName(severity, 0) })).toHaveAttribute(
        "aria-pressed",
        "true"
      );
    }
    for (const other of DEFECTDOJO_SEVERITIES.filter((item) => counts[item] > 0)) {
      await expect(
        group(canvas, RUNTIME_CAPTION).getByRole("button", { name: tileName(other, counts[other]) })
      ).toBeVisible();
    }

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(urlSearch(canvas)).toEqual({}));
  },
};

export const MitigatedAtRuntime: Story = {
  decorators: seeded({ code: "codeMitigated", runtime: null }, "/?state=mitigated"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const code = section(canvas, CODE_TITLE);
    const runtime = section(canvas, RUNTIME_TITLE);

    await expect(bodyRows(await findingsTable(code, CODE_TITLE))).toHaveLength(
      recordedData("codeMitigated").findings.length
    );

    // The heading and the note: no caption, no tiles, no list, no link.
    await expect(runtime.getByText(RUNTIME_WITHOUT_MITIGATED_NOTE)).toBeVisible();
    await expect(runtime.queryByText(RUNTIME_CAPTION)).not.toBeInTheDocument();
    await expect(runtime.queryByRole("group")).not.toBeInTheDocument();
    await expect(runtime.queryByRole("table")).not.toBeInTheDocument();
    await expect(runtime.queryByRole("link")).not.toBeInTheDocument();
    await expect(runtime.queryByText(NO_MATCH)).not.toBeInTheDocument();

    await expect(barControl(canvas, "State")).toHaveTextContent("Mitigated");
    await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);
    await expectClear(canvas, true);
  },
};

export const TruncatedSynthetic: Story = {
  decorators: seededWith(syntheticTruncatedTriaged(), "/?state=falsePositive"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const runtime = section(canvas, RUNTIME_TITLE);
    const tiles = group(canvas, RUNTIME_CAPTION);

    await expect(
      await runtime.findByText(
        `The list holds the ${SYNTHETIC_TRIAGED_TOTAL} most severe findings of this state; DefectDojo has more.`
      )
    ).toBeVisible();
    // The counts are floors: the total and the least severe severity that has a row print "n+"; the lower ones are not drawn.
    await expect(tiles.getByText(`${formatCount(SYNTHETIC_TRIAGED_TOTAL)}+`)).toBeVisible();
    await expect(
      tiles.getByRole("button", { name: tileName("Critical", SYNTHETIC_TRIAGED_COUNTS.Critical) })
    ).toBeVisible();
    await expect(tiles.getByRole("button", { name: tileName("High", SYNTHETIC_TRIAGED_COUNTS.High) })).toBeVisible();
    await expect(
      tiles.getByRole("button", { name: `Medium ${formatCount(SYNTHETIC_TRIAGED_COUNTS.Medium)}+` })
    ).toBeVisible();
    for (const severity of ["Low", "Info"]) {
      await expect(tiles.queryByRole("button", { name: new RegExp(`^${severity}`) })).not.toBeInTheDocument();
    }

    await expect(bodyRows(await findingsTable(runtime, RUNTIME_TITLE))).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(runtime.getByText(`1-${PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${SYNTHETIC_TRIAGED_TOTAL}`)).toBeVisible();
    await expect(runtime.getByRole("button", { name: "Next page" })).toBeEnabled();
    await expect(section(canvas, CODE_TITLE).queryByText(/The list holds the/)).not.toBeInTheDocument();
  },
};

export const NotConfigured: Story = {
  decorators: seededWith(recordedUnavailable("notConfigured")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Both sections read one DefectDojo: the page says so once, with no bar and no heading.
    await expect(await canvas.findByText("DefectDojo is not connected")).toBeVisible();
    await expect(canvas.getAllByText("DefectDojo is not connected")).toHaveLength(1);
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    await expect(barLabels(canvasElement)).toEqual([]);
  },
};

export const Unreachable: Story = {
  decorators: seededWith(recordedUnavailable("unreachable")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const alerts = await canvas.findAllByRole("alert");
    await expect(alerts).toHaveLength(1);
    const alert = within(alerts[0]);
    await expect(alert.getByText("DefectDojo is unreachable")).toBeVisible();
    await expect(alert.getByText("Exposed secrets cannot be loaded.")).toBeVisible();
    // The page asks again on mount, as it does after an outage; the button is off while it does.
    await waitFor(() => expect(alert.getByRole("button", { name: "Retry" })).toBeEnabled());
    await expect(canvas.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    await expect(alerts[0]).not.toHaveTextContent(/https?:|token/i);
    await expect(barLabels(canvasElement)).toEqual([]);
  },
};

export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), seededBarOnly()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Each section fails on its own, under its heading: the answer is not a DefectDojo state.
    for (const title of [CODE_TITLE, RUNTIME_TITLE]) {
      const list = section(canvas, title);
      const alert = within(await list.findByRole("alert"));
      await expect(alert.getByText(FORBIDDEN_MESSAGE)).toBeVisible();
      await waitFor(() => expect(alert.getByRole("button", { name: "Retry" })).toBeEnabled());
      await expect(list.queryByRole("link")).not.toBeInTheDocument();
    }
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(barLabels(canvasElement)).toEqual(SECRET_BAR_LABELS);
    await expect(barControl(canvas, "State")).toBeEnabled();
  },
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), seededBarOnly()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByRole("heading", { level: 3 })).toHaveLength(2);
    // The tiles of each section are skeletons, announced once each.
    const busy = (await canvas.findAllByRole("status")).filter((status) => status.getAttribute("aria-busy") === "true");
    await expect(busy).toHaveLength(2);
    for (const status of busy) {
      await expect(within(status).getByText("Loading...")).toBeInTheDocument();
    }
    await expect(canvas.queryByRole("group")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(barControl(canvas, "State")).toBeEnabled();
  },
};

export const CoreVolumeSynthetic: Story = {
  decorators: seededWith(syntheticCoreVolume()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const runtime = section(canvas, RUNTIME_TITLE);
    await findingsTable(runtime, RUNTIME_TITLE);
    const tiles = group(canvas, RUNTIME_CAPTION);

    await expect(tiles.getByText(formatCount(SYNTHETIC_CORE_TOTAL))).toBeVisible();
    for (const severity of DEFECTDOJO_SEVERITIES) {
      await expect(
        tiles.getByRole("button", { name: tileName(severity, SYNTHETIC_CORE_COUNTS[severity]) })
      ).toBeVisible();
    }
    await expect(runtime.getByText(`1-${PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${SYNTHETIC_CORE_TOTAL}`)).toBeVisible();
  },
};

export const CodeSecondPageSynthetic: Story = {
  args: { search: { codePage: 2 } },
  decorators: seededWith(syntheticCodeSecondPage(), "/?codePage=2"),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const code = section(canvas, CODE_TITLE);
    const runtime = section(canvas, RUNTIME_TITLE);

    await expect(bodyRows(await findingsTable(code, CODE_TITLE))).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(
      code.getByText(
        `${PLATFORM_LIST_DEFAULT_PAGE_SIZE + 1}-${2 * PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${SYNTHETIC_CODE_TOTAL}`
      )
    ).toBeVisible();
    // Counted from the summary: the page holds a part of the findings, and the tile says all of them.
    await expect(group(canvas, CODE_CAPTION).getByText(formatCount(SYNTHETIC_CODE_TOTAL))).toBeVisible();
    await expect(runtime.getByRole("button", { name: "Next page" })).toBeDisabled();

    // Each list pages on its own.
    await userEvent.click(code.getByRole("button", { name: "Next page" }));
    await expect(args.onSearchChange).toHaveBeenLastCalledWith({ codePage: 3 });
    await userEvent.click(code.getByRole("button", { name: "Previous page" }));
    await expect(args.onSearchChange).toHaveBeenLastCalledWith({ codePage: 1 });
    await expect(urlSearch(canvas)).toEqual({ codePage: 2 });

    // A filter is the form's: the provider drops the page keys from the URL in its own write, and the page is not told.
    await pickOption(canvasElement, "State", "False positive");
    await waitFor(() => expect(urlSearch(canvas)).toEqual({ state: "falsePositive" }));
    await expect(args.onSearchChange).toHaveBeenCalledTimes(2);
  },
};

export const FilterChanges: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeDefault" }),
  play: async ({ canvasElement, args, step }) => {
    const canvas = within(canvasElement);
    await findingsTable(section(canvas, CODE_TITLE), CODE_TITLE);
    const clusters = recordedClusters("runtimeClusterNamespace");
    const workloadNamespace = recordedWorkloadNamespace("runtimeClusterNamespace");
    const place = namespaceOption(clusters[0], workloadNamespace);
    const codebase = recordedCodebase("codeCodebase");

    await step("Project", async () => {
      await pickOption(canvasElement, "Project", codebase);
      await expect(barControl(canvas, "Project")).toHaveTextContent(codebase);
      await expectClear(canvas, true);
    });

    await step("Namespace", async () => {
      await pickOption(canvasElement, "Namespace", place);
      await expect(barControl(canvas, "Namespace")).toHaveTextContent(place);
    });

    await step("State", async () => {
      await pickOption(canvasElement, "State", "False positive");
      await expect(barControl(canvas, "State")).toHaveTextContent("False positive");

      await pickOption(canvasElement, "State", "Mitigated");
      await expect(barControl(canvas, "State")).toHaveTextContent("Mitigated");
    });

    await step("Clear", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
      await expect(barControl(canvas, "Project")).toHaveTextContent("Select project");
      await expect(barControl(canvas, "Namespace")).toHaveTextContent("Select namespace");
      await expect(barControl(canvas, "State")).toHaveTextContent("Active");
      await expectClear(canvas, false);
    });

    // A filter is the form's: the page keys of the URL are the provider's to drop, so the page is not told.
    await expect(args.onSearchChange).not.toHaveBeenCalled();
  },
};

export const BarTooltips: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeDefault" }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await findingsTable(section(canvas, CODE_TITLE), CODE_TITLE);

    // Both scopes are controls of one bar: each says which list it narrows.
    await expectBarTooltip(canvasElement, "Namespace", "Narrows the Runtime list.");
    await expectBarTooltip(canvasElement, "Project", "Narrows the Code list.");
  },
};

export const ProjectFilter: Story = {
  decorators: seeded(
    { code: "codeCodebase", runtime: "runtimeDefault" },
    `/?codebase=${recordedCodebase("codeCodebase")}`
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const codebase = recordedCodebase("codeCodebase");
    const code = recordedData("codeCodebase");
    const codeTable = await findingsTable(section(canvas, CODE_TITLE), CODE_TITLE);
    const runtimeTable = await findingsTable(section(canvas, RUNTIME_TITLE), RUNTIME_TITLE);

    await expect(barControl(canvas, "Project")).toHaveTextContent(codebase);
    await expectClear(canvas, true);
    await expect(bodyRows(codeTable)).toHaveLength(code.findings.length);
    await expect(codeTable.getAllByRole("link", { name: `Security findings of ${codebase}` })).toHaveLength(
      code.findings.length
    );
    // The Project narrows the Code list only, and the Code link carries it.
    await expect(bodyRows(runtimeTable)).toHaveLength(recordedData("runtimeDefault").findings.length);
    await expect(linkSearch(section(canvas, CODE_TITLE).getByRole("link", { name: CODE_LINK }))).toEqual({
      level: "code",
      codebase,
    });
    await expect(linkSearch(section(canvas, RUNTIME_TITLE).getByRole("link", { name: RUNTIME_LINK }))).toEqual({
      level: "runtime",
    });
  },
};

export const PlaceFilter: Story = {
  decorators: seeded(
    { code: "codeDefault", runtime: "runtimeClusterNamespace" },
    `/?namespace=${recordedWorkloadNamespace("runtimeClusterNamespace")}&cluster=${recordedClusters("runtimeClusterNamespace")[0]}`
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clusters = recordedClusters("runtimeClusterNamespace");
    const workloadNamespace = recordedWorkloadNamespace("runtimeClusterNamespace");
    const runtime = recordedData("runtimeClusterNamespace");
    const codeTable = await findingsTable(section(canvas, CODE_TITLE), CODE_TITLE);
    const runtimeTable = await findingsTable(section(canvas, RUNTIME_TITLE), RUNTIME_TITLE);

    await expect(barControl(canvas, "Namespace")).toHaveTextContent(namespaceOption(clusters[0], workloadNamespace));
    await expectClear(canvas, true);
    await expect(bodyRows(runtimeTable)).toHaveLength(runtime.findings.length);
    await expect(runtimeTable.getAllByText(`${clusters[0]} / ${workloadNamespace}`)).toHaveLength(
      runtime.findings.length
    );
    // The Namespace narrows the Runtime list only, and the Runtime link carries it with its cluster.
    await expect(bodyRows(codeTable)).toHaveLength(recordedData("codeDefault").findings.length);
    await expect(linkSearch(section(canvas, RUNTIME_TITLE).getByRole("link", { name: RUNTIME_LINK }))).toEqual({
      level: "runtime",
      namespace: workloadNamespace,
      cluster: clusters,
    });
    await expect(linkSearch(section(canvas, CODE_TITLE).getByRole("link", { name: CODE_LINK }))).toEqual({
      level: "code",
    });
  },
};

export const TriagedState: Story = {
  decorators: seeded({ code: "codeTriaged", runtime: "runtimeTriaged" }, "/?state=falsePositive"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = "False positive";

    await expect(barControl(canvas, "State")).toHaveTextContent(label);

    // DefectDojo marks a false positive mitigated too: the row shows its triage state only.
    for (const [title, scenario] of [
      [CODE_TITLE, "codeTriaged"],
      [RUNTIME_TITLE, "runtimeTriaged"],
    ] as const) {
      const { findings, total } = recordedData(scenario);
      if (findings.length === 0) {
        throw new Error(`The recording of ${scenario} holds no finding: the story asserts its rows`);
      }
      const list = section(canvas, title);
      const table = await findingsTable(list, title);
      await expect(bodyRows(table)).toHaveLength(findings.length);
      await expect(list.getByText(`1-${findings.length} of ${total}`)).toBeVisible();
      for (const finding of findings) {
        const row = findingRow(table, finding);
        await expect(row.getByText(label)).toBeVisible();
        await expect(row.queryByText("Mitigated")).not.toBeInTheDocument();
      }
    }
    await expectNoSecretText(canvasElement);
  },
};
