// Data: answers of the procedures recorded on the testbed (see ../../__fixtures__/seed.ts). The plays read every value
// from the recording and throw when it lacks what they assert: a Runtime finding with a codebase and one without, a
// finding in each triaged list. The recorder enforces findings in the default lists.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { PLATFORM_LIST_DEFAULT_PAGE_SIZE, type DefectDojoSeverity, type PlatformFinding } from "@my-project/shared";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc } from "@sb/index";
import { RUNTIME_WITHOUT_MITIGATED_NOTE } from "@/modules/platform/security/components/defectdojo/constants";
import { SecretFilter } from "@/modules/platform/security/components/defectdojo/__fixtures__/filterWrappers";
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
  optionNames,
  pickOption,
  stagePath,
  urlSearch,
} from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { ExposedSecrets } from ".";
import {
  SYNTHETIC_CODE_TOTAL,
  SYNTHETIC_TRIAGED_TOTAL,
  syntheticCodeSecondPage,
  syntheticRuntimeNoActiveFindings,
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
const RUNTIME_TITLE = "Secrets in running workloads";
const NO_MATCH = "No findings match the filters.";
const SECRET_TEXT = /fixture-secret-value|\*\*(?:Secret|Match):\*\*/;

const seededWith = (page: RecordedPage, initialUrl = "/") => [
  withAppProviders({ seedQueryCache: seedPage(page), initialUrl, contentWrapper: SecretFilter }),
];

const seeded = (scenarios: { code: CodeScenario; runtime: RuntimeScenario | null }, initialUrl = "/") =>
  seededWith(recordedPage(scenarios), initialUrl);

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

const defectDojoLink = (finding: PlatformFinding) => `${finding.title} (opens DefectDojo in a new tab)`;

const card = (canvas: Scope, title: string): Scope => {
  const root = canvas.getByRole("heading", { name: title }).parentElement;
  if (!root) {
    throw new Error(`No card of ${title}`);
  }
  return within(root);
};

const findingsTable = async (list: Scope, caption: string): Promise<Scope> =>
  within(await list.findByRole("table", { name: caption }));

/** The link to the finding names its whole title, so it is in one row of the table: `getByRole` throws on a repeat. */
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

export const DefaultLists: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeDefault" }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lists = [
      { title: CODE_TITLE, data: recordedData("codeDefault") },
      { title: RUNTIME_TITLE, data: recordedData("runtimeDefault") },
    ];

    await expect(await canvas.findAllByRole("heading", { level: 3 })).toHaveLength(lists.length);
    await expect(canvas.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      CODE_TITLE,
      RUNTIME_TITLE,
    ]);

    for (const { title, data } of lists) {
      const list = card(canvas, title);
      const table = await findingsTable(list, title);

      await expect(bodyRows(table)).toHaveLength(data.findings.length);
      for (const name of ["Severity", "Rule", "File : line", "Found in"]) {
        await expect(table.getByRole("columnheader", { name })).toBeVisible();
      }
      for (const name of ["Finding", "Location"]) {
        await expect(table.queryByRole("columnheader", { name })).not.toBeInTheDocument();
      }
      await expect(list.getByText(`1-${data.findings.length} of ${data.total}`)).toBeVisible();
      await expect(list.getByRole("button", { name: "Previous page" })).toBeDisabled();
      await expect(list.getByRole("button", { name: "Next page" })).toBeDisabled();
      await expect(list.queryByText(/The list holds the/)).not.toBeInTheDocument();
    }

    await expect(barLabels(canvasElement)).toEqual(SECRET_BAR_LABELS);
    await expect(barControl(canvas, "Namespace")).toHaveTextContent("Select namespace");
    await expect(barControl(canvas, "Project")).toHaveTextContent("Select project");
    await expect(barControl(canvas, "Severity")).toHaveTextContent("All severities");
    await expect(barControl(canvas, "State")).toHaveTextContent("Active");
    await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);
    await expectClear(canvas, false);

    await expectNoSecretText(canvasElement);
  },
};

export const FoundIn: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeDefault" }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const codeTable = await findingsTable(card(canvas, CODE_TITLE), CODE_TITLE);
    const runtimeTable = await findingsTable(card(canvas, RUNTIME_TITLE), RUNTIME_TITLE);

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

export const FilterChanges: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeDefault" }),
  play: async ({ canvasElement, args, step }) => {
    const canvas = within(canvasElement);
    await findingsTable(card(canvas, CODE_TITLE), CODE_TITLE);
    const clusters = recordedClusters("runtimeClusterNamespace");
    const workloadNamespace = recordedWorkloadNamespace("runtimeClusterNamespace");
    const place = namespaceOption(clusters[0], workloadNamespace);
    const codebase = recordedCodebase("codeCodebase");
    const severity = recordedSeverity("runtimeSeverity");

    await step("Project", async () => {
      await pickOption(canvasElement, "Project", codebase);
      await expect(barControl(canvas, "Project")).toHaveTextContent(codebase);
      await expectClear(canvas, true);
    });

    await step("Namespace", async () => {
      await pickOption(canvasElement, "Namespace", place);
      await expect(barControl(canvas, "Namespace")).toHaveTextContent(place);
    });

    await step("Severity", async () => {
      await pickOption(canvasElement, "Severity", severity);
      await expect(barControl(canvas, "Severity")).toHaveTextContent(severity);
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
      await expect(barControl(canvas, "Severity")).toHaveTextContent("All severities");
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
    await findingsTable(card(canvas, CODE_TITLE), CODE_TITLE);

    // Both scopes are controls of one bar: each says which list it narrows.
    for (const [label, tip] of [
      ["Namespace", "Narrows the Runtime list."],
      ["Project", "Narrows the Code list."],
    ] as const) {
      await expectBarTooltip(canvasElement, label, tip);
    }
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
    const codeTable = await findingsTable(card(canvas, CODE_TITLE), CODE_TITLE);
    const runtimeTable = await findingsTable(card(canvas, RUNTIME_TITLE), RUNTIME_TITLE);

    await expect(barControl(canvas, "Project")).toHaveTextContent(codebase);
    await expectClear(canvas, true);
    await expect(bodyRows(codeTable)).toHaveLength(code.findings.length);
    await expect(codeTable.getAllByRole("link", { name: `Security findings of ${codebase}` })).toHaveLength(
      code.findings.length
    );
    // The Project narrows the Code list only.
    await expect(bodyRows(runtimeTable)).toHaveLength(recordedData("runtimeDefault").findings.length);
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
    const codeTable = await findingsTable(card(canvas, CODE_TITLE), CODE_TITLE);
    const runtimeTable = await findingsTable(card(canvas, RUNTIME_TITLE), RUNTIME_TITLE);

    await expect(barControl(canvas, "Namespace")).toHaveTextContent(namespaceOption(clusters[0], workloadNamespace));
    await expectClear(canvas, true);
    await expect(bodyRows(runtimeTable)).toHaveLength(runtime.findings.length);
    await expect(runtimeTable.getAllByText(`${clusters[0]} / ${workloadNamespace}`)).toHaveLength(
      runtime.findings.length
    );
    // The Namespace narrows the Runtime list only.
    await expect(bodyRows(codeTable)).toHaveLength(recordedData("codeDefault").findings.length);
  },
};

export const SeverityFilter: Story = {
  decorators: seeded(
    { code: "codeSeverity", runtime: "runtimeSeverity" },
    `/?severity=${recordedSeverity("runtimeSeverity")}`
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const severity = recordedSeverity("runtimeSeverity");
    const runtime = recordedData("runtimeSeverity");
    const runtimeTable = await findingsTable(card(canvas, RUNTIME_TITLE), RUNTIME_TITLE);
    const code = card(canvas, CODE_TITLE);

    await expect(barControl(canvas, "Severity")).toHaveTextContent(severity);
    await expect(bodyRows(runtimeTable)).toHaveLength(runtime.findings.length);
    await expect(runtimeTable.getAllByText(severity)).toHaveLength(runtime.findings.length);

    // The Code list holds no finding of this severity.
    recordedEmpty("codeSeverity");
    await expect(code.getByText(NO_MATCH)).toBeVisible();
    await expect(code.queryByRole("table")).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(barControl(canvas, "Severity")).toHaveTextContent("All severities");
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
      const list = card(canvas, title);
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

export const MitigatedState: Story = {
  decorators: seeded({ code: "codeMitigated", runtime: null }, "/?state=mitigated"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const code = card(canvas, CODE_TITLE);
    const runtime = card(canvas, RUNTIME_TITLE);

    // Mitigated leaves out the false positives, which DefectDojo marks mitigated too.
    recordedEmpty("codeMitigated");
    await expect(await code.findByText(NO_MATCH)).toBeVisible();
    await expect(code.queryByRole("table")).not.toBeInTheDocument();

    await expect(runtime.getByText(RUNTIME_WITHOUT_MITIGATED_NOTE)).toBeVisible();
    await expect(runtime.queryByRole("table")).not.toBeInTheDocument();
    await expect(runtime.queryByText(NO_MATCH)).not.toBeInTheDocument();

    // This page keeps Mitigated at every Level of its two lists, and the bar offers it.
    await expect(barControl(canvas, "State")).toHaveTextContent("Mitigated");
    await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);
    await expectClear(canvas, true);
  },
};

export const RuntimeNoScanData: Story = {
  decorators: seeded({ code: "codeDefault", runtime: "runtimeNoScanData" }, "/?namespace=gone&cluster=no-such-cluster"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const runtime = card(canvas, RUNTIME_TITLE);

    await expect(await runtime.findByText("No scan data")).toBeVisible();
    await expect(
      runtime.getByText("The security operator has not reported secret findings for this installation.")
    ).toBeVisible();
    await expect(runtime.queryByRole("table")).not.toBeInTheDocument();
    await expect(runtime.queryByText("No findings")).not.toBeInTheDocument();

    const codeTable = await findingsTable(card(canvas, CODE_TITLE), CODE_TITLE);
    await expect(bodyRows(codeTable)).toHaveLength(recordedData("codeDefault").findings.length);

    // A namespace that the scope does not list shows as it was given.
    await expect(barControl(canvas, "Namespace")).toHaveTextContent("gone");
  },
};

export const CodeNoScanData: Story = {
  decorators: seeded(
    { code: "codeNoScanData", runtime: "runtimeDefault" },
    `/?codebase=${recordedCodebase("codeNoScanData")}`
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const code = card(canvas, CODE_TITLE);

    await expect(await code.findByText("No scan data")).toBeVisible();
    await expect(
      code.getByText("The CI security scan has not reported secret findings for this project.")
    ).toBeVisible();
    await expect(code.queryByRole("table")).not.toBeInTheDocument();

    const runtimeTable = await findingsTable(card(canvas, RUNTIME_TITLE), RUNTIME_TITLE);
    await expect(bodyRows(runtimeTable)).toHaveLength(recordedData("runtimeDefault").findings.length);
  },
};

export const NoMatch: Story = {
  decorators: seeded(
    { code: "codeNoMatch", runtime: "runtimeNoMatch" },
    `/?severity=${recordedSeverity("codeNoMatch")}`
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Each recording answers state "data" with total 0: a filter matched no finding.
    recordedEmpty("codeNoMatch");
    recordedEmpty("runtimeNoMatch");
    for (const title of [CODE_TITLE, RUNTIME_TITLE]) {
      const list = card(canvas, title);
      await expectNoMatch(list, NO_MATCH);
      await expect(list.queryByRole("table")).not.toBeInTheDocument();
      await expect(list.queryByText("No scan data")).not.toBeInTheDocument();
      await expect(list.queryByText(/No active findings/)).not.toBeInTheDocument();
      await expect(list.queryByText("Rows per page:")).not.toBeInTheDocument();
    }

    await expect(barControl(canvas, "Severity")).toHaveTextContent(recordedSeverity("codeNoMatch"));
    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(barControl(canvas, "Severity")).toHaveTextContent("All severities");
  },
};

export const CodeSecondPageSynthetic: Story = {
  args: { search: { codePage: 2 } },
  decorators: seededWith(syntheticCodeSecondPage(), "/?codePage=2"),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const code = card(canvas, CODE_TITLE);
    const runtime = card(canvas, RUNTIME_TITLE);

    await expect(bodyRows(await findingsTable(code, CODE_TITLE))).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(
      code.getByText(
        `${PLATFORM_LIST_DEFAULT_PAGE_SIZE + 1}-${2 * PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${SYNTHETIC_CODE_TOTAL}`
      )
    ).toBeVisible();
    await expect(runtime.getByRole("button", { name: "Next page" })).toBeDisabled();

    // Each list pages on its own; a filter starts both at their first page again.
    await userEvent.click(code.getByRole("button", { name: "Next page" }));
    await expect(args.onSearchChange).toHaveBeenLastCalledWith({ codePage: 3 });
    await userEvent.click(code.getByRole("button", { name: "Previous page" }));
    await expect(args.onSearchChange).toHaveBeenLastCalledWith({ codePage: 1 });
    await expect(urlSearch(canvas)).toEqual({ codePage: 2 });
    // A filter is the form's: the provider drops the page keys from the URL in its own write, and the page is not told.
    await pickOption(canvasElement, "Severity", "Critical");
    await expect(barControl(canvas, "Severity")).toHaveTextContent("Critical");
    await waitFor(() => expect(urlSearch(canvas)).toEqual({ severity: "Critical" }));
    await expect(args.onSearchChange).toHaveBeenCalledTimes(2);
  },
};

export const RuntimeTriagedTruncatedSynthetic: Story = {
  decorators: seededWith(syntheticTruncatedTriaged(), "/?state=falsePositive"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const runtime = card(canvas, RUNTIME_TITLE);

    await expect(
      runtime.getByText(
        `The list holds the ${SYNTHETIC_TRIAGED_TOTAL} most severe findings of this state; DefectDojo has more.`
      )
    ).toBeVisible();
    await expect(bodyRows(await findingsTable(runtime, RUNTIME_TITLE))).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(runtime.getByText(`1-${PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${SYNTHETIC_TRIAGED_TOTAL}`)).toBeVisible();
    await expect(runtime.getByRole("button", { name: "Next page" })).toBeEnabled();
    await expect(card(canvas, CODE_TITLE).queryByText(/The list holds the/)).not.toBeInTheDocument();
  },
};

export const CodeNoActiveFindings: Story = {
  decorators: seeded(
    { code: "codeNoActive", runtime: "runtimeDefault" },
    `/?codebase=${recordedCodebase("codeNoActive")}`
  ),
  play: async ({ canvasElement }) => {
    const code = card(within(canvasElement), CODE_TITLE);

    // The codebase has Gitleaks scans and none of their findings is active.
    recordedEmpty("codeNoActive");
    await expect(await code.findByText("No active findings.")).toBeVisible();
    await expect(code.queryByText(NO_MATCH)).not.toBeInTheDocument();
    await expect(code.queryByText("No scan data")).not.toBeInTheDocument();
    await expect(code.queryByRole("table")).not.toBeInTheDocument();
  },
};

export const RuntimeNoActiveFindingsSynthetic: Story = {
  decorators: seededWith(syntheticRuntimeNoActiveFindings()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const runtime = card(canvas, RUNTIME_TITLE);

    await expect(await runtime.findByText("No active findings.")).toBeVisible();
    await expect(runtime.queryByText(NO_MATCH)).not.toBeInTheDocument();
    await expect(runtime.queryByRole("table")).not.toBeInTheDocument();
    await expect(bodyRows(await findingsTable(card(canvas, CODE_TITLE), CODE_TITLE))).toHaveLength(
      recordedData("codeDefault").findings.length
    );
  },
};

export const NotConfigured: Story = {
  decorators: seededWith(recordedUnavailable("notConfigured")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Both lists read one DefectDojo: the page says so once, in place of the cards.
    await expect(await canvas.findByText("DefectDojo is not connected")).toBeVisible();
    await expect(canvas.getAllByText("DefectDojo is not connected")).toHaveLength(1);
    await expect(canvas.getByRole("link", { name: /Learn more/ })).toHaveAttribute(
      "href",
      expect.stringContaining("defectdojo")
    );
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    for (const title of [CODE_TITLE, RUNTIME_TITLE]) {
      await expect(canvas.queryByRole("heading", { name: title })).not.toBeInTheDocument();
    }
    await expect(barLabels(canvasElement)).toEqual(SECRET_BAR_LABELS);
    await expect(barControl(canvas, "State")).toBeEnabled();
    await expect(barControl(canvas, "Namespace")).toBeEnabled();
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
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(alerts[0]).not.toHaveTextContent(/https?:|token/i);
    await expect(barLabels(canvasElement)).toEqual(SECRET_BAR_LABELS);
    await expect(barControl(canvas, "State")).toBeEnabled();
  },
};

export const KubernetesReadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders({ contentWrapper: SecretFilter })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Each card fails on its own: the answer is not a DefectDojo state.
    for (const title of [CODE_TITLE, RUNTIME_TITLE]) {
      const alert = within(await card(canvas, title).findByRole("alert"));
      await expect(alert.getByText("Failed to load security findings")).toBeVisible();
      await expect(alert.getByText(FORBIDDEN_MESSAGE)).toBeVisible();
      await waitFor(() => expect(alert.getByRole("button", { name: "Retry" })).toBeEnabled());
    }
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(barLabels(canvasElement)).toEqual(SECRET_BAR_LABELS);
    await expect(barControl(canvas, "State")).toBeEnabled();
  },
};
