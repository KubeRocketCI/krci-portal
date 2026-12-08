// Data: answers of the procedures recorded on the testbed (see ../../__fixtures__/seed.ts). The stories whose names end
// in Synthetic use data derived from the recording (see ../../__fixtures__/synthetic.ts): the testbed lacks those
// states.
// The recording: the first row of the default Runtime page is in the namespace argocd, which no Environment deploys to;
// the rows of the Environments demo / dev (with the codebase test-go-app) and demo / qa follow. The Stage clusters are
// in-cluster and remote-cluster; demo / prod is on remote-cluster.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { PLATFORM_LIST_DEFAULT_PAGE_SIZE } from "@my-project/shared";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc } from "@sb/index";
import { VulnerabilityFilter } from "@/modules/platform/security/components/defectdojo/__fixtures__/filterWrappers";
import {
  ALL_STATE_LABELS,
  FORBIDDEN_MESSAGE,
  PROJECT_BAR_LABELS,
  RUNTIME_BAR_LABELS,
  barControl,
  barLabels,
  bodyRows,
  expectClear,
  expectNoMatch,
  optionNames,
  pickOption,
  urlSearch,
} from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { Vulnerabilities } from ".";
import {
  recordedPage,
  recordedUnavailable,
  seedPage,
  TESTBED_NAMESPACE,
  type ListScenario,
  type RecordedPage,
} from "../../__fixtures__/seed";
import {
  SYNTHETIC_TRIAGED_TOTAL,
  syntheticNoActiveFindings,
  syntheticTruncatedTriaged,
} from "../../__fixtures__/synthetic";

const meta = {
  title: "Platform/Security/Vulnerabilities",
  component: Vulnerabilities,
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
  args: { search: {}, onSearchChange: fn(), namespace: TESTBED_NAMESPACE, clusterName: "in-cluster" },
} satisfies Meta<typeof Vulnerabilities>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

// The scope of the recording has two Stage clusters, so a place reads "cluster / namespace".
const DEV_NAMESPACE_OPTION = "in-cluster / krci-demo-dev (demo / dev)";
const PROD_NAMESPACE_OPTION = "remote-cluster / krci-demo-prod (demo / prod)";
const NON_STAGE_NAMESPACE_OPTION = "in-cluster / argocd";

const STAGE_LINK = "Environment demo / dev";
const DEV_CODEBASE_LINK = "Security findings of test-go-app";
const STAGE_PATH = `/c/in-cluster/cdpipelines/${TESTBED_NAMESPACE}/demo/stages/dev`;
const CODEBASE_PATH = `/c/in-cluster/projects/${TESTBED_NAMESPACE}/test-go-app`;

const seededWith = (page: RecordedPage, initialUrl = "/") => [
  withAppProviders({ seedQueryCache: seedPage(page), initialUrl, contentWrapper: VulnerabilityFilter }),
];

const seeded = (scenario: ListScenario, initialUrl = "/") => seededWith(recordedPage(scenario), initialUrl);

function recordedData(scenario: ListScenario) {
  const { output } = recordedPage(scenario).list;
  if (output.state !== "data") {
    throw new Error(`The recording of ${scenario} holds no data`);
  }
  return output;
}

const findingsTable = async (canvasElement: HTMLElement): Promise<Scope> =>
  within(await within(canvasElement).findByRole("table", { name: "Vulnerability findings" }));

/** The title must occur once on the page: `getByText` throws on a repeat. */
async function findingRow(canvasElement: HTMLElement, title: string): Promise<Scope> {
  const row = (await findingsTable(canvasElement)).getByText(title).closest("tr");
  if (!row) {
    throw new Error(`No row of ${title}`);
  }
  return within(row);
}

export const RuntimeDefault: Story = {
  decorators: seeded("runtimeDefault"),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);

    await expect(bodyRows(table)).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    for (const name of ["Severity", "Finding", "Vulnerability", "Component", "Fix", "Found in"]) {
      await expect(table.getByRole("columnheader", { name })).toBeVisible();
    }
    await expect(table.queryByRole("columnheader", { name: "Location" })).not.toBeInTheDocument();
    await expect(
      canvas.getByText(`1-${PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${recordedData("runtimeDefault").total}`)
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Next page" })).toBeEnabled();
    await expect(canvas.queryByText(/The list holds the/)).not.toBeInTheDocument();

    await expect(barLabels(canvasElement)).toEqual(RUNTIME_BAR_LABELS);
    await expect(barControl(canvas, "Search")).toHaveValue("");
    await expect(barControl(canvas, "Search")).toHaveAttribute("placeholder", "Search vulnerabilities");
    await expect(barControl(canvas, "Level")).toHaveTextContent("Runtime");
    await expect(barControl(canvas, "Namespace")).toHaveTextContent("Select namespace");
    await expect(barControl(canvas, "Severity")).toHaveTextContent("All severities");
    await expect(barControl(canvas, "State")).toHaveTextContent("Active");
    await expectClear(canvas, false);

    await expect(args.onSearchChange).not.toHaveBeenCalled();
  },
};

export const RuntimeStatesWithoutMitigated: Story = {
  decorators: seeded("runtimeDefault", "/?state=mitigated"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await findingsTable(canvasElement);

    // A link with Mitigated at Runtime opens in the state the Level rules give: Active, which is no filter.
    await expect(barControl(canvas, "State")).toHaveTextContent("Active");
    await expectClear(canvas, false);
    await expect(await optionNames(canvasElement, "State")).toEqual([
      "Active",
      "False positive",
      "Out of scope",
      "Risk accepted",
    ]);
  },
};

export const RuntimeFoundIn: Story = {
  decorators: seeded("runtimeDefault"),
  play: async ({ canvasElement }) => {
    const table = await findingsTable(canvasElement);

    // A namespace no Environment deploys to: the place as text, and no link into the portal.
    const argocd = within(bodyRows(table)[0]);
    await expect(argocd.getByText("in-cluster / argocd")).toBeVisible();
    await expect(
      argocd.getByText("statefulset.argocd-application-controller / application-controller : v3.5.3")
    ).toBeVisible();
    await expect(argocd.queryByRole("link", { name: /^Environment / })).not.toBeInTheDocument();
    await expect(argocd.queryByRole("link", { name: /^Security findings of / })).not.toBeInTheDocument();
    await expect(argocd.getByRole("link", { name: /^Finding CVE-2026-77459 / })).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/defectdojo\.example\.test\/finding\/\d+$/)
    );

    // The Environment that deploys the codebase: both links, the codebase one focused on the Environment.
    const dev = await findingRow(canvasElement, "CVE-2099-00000 Fixture-PKG-0-0 1.0.0");
    await expect(dev.getByText("in-cluster / krci-demo-dev")).toBeVisible();
    await expect(dev.getByText("deployment.test-go-app / test-go-app : main-20261123-090000")).toBeVisible();
    await expect(dev.getByRole("link", { name: STAGE_LINK })).toHaveAttribute(
      "href",
      expect.stringContaining(STAGE_PATH)
    );
    await expect(dev.getByRole("link", { name: DEV_CODEBASE_LINK })).toHaveAttribute(
      "href",
      expect.stringContaining(`${CODEBASE_PATH}?tab=findings&cdPipeline=demo&stage=dev`)
    );

    // An Environment whose Application is not the codebase's: the Environment link only.
    const qa = await findingRow(canvasElement, "CVE-2099-06000 Fixture-PKG-6-0 1.0.0");
    await expect(qa.getByRole("link", { name: "Environment demo / qa" })).toBeVisible();
    await expect(qa.queryByRole("link", { name: /^Security findings of / })).not.toBeInTheDocument();
  },
};

export const RuntimeSecondPage: Story = {
  args: { search: { page: 2 } },
  decorators: seeded("runtimeSecondPage", "/?page=2"),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);

    await expect(bodyRows(table)).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(
      canvas.getByText(
        `${PLATFORM_LIST_DEFAULT_PAGE_SIZE + 1}-${2 * PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${recordedData("runtimeSecondPage").total}`
      )
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Previous page" })).toBeEnabled();

    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await expect(args.onSearchChange).toHaveBeenLastCalledWith({ page: 3 });

    await userEvent.click(canvas.getByRole("button", { name: "Previous page" }));
    await expect(args.onSearchChange).toHaveBeenLastCalledWith({ page: 1 });
    await expect(urlSearch(canvas)).toEqual({ page: 2 });

    // A filter is the form's: the provider drops the page from the URL in its own write, and the page is not told.
    await pickOption(canvasElement, "Severity", "Critical");
    await expect(barControl(canvas, "Severity")).toHaveTextContent("Critical");
    await waitFor(() => expect(urlSearch(canvas)).toEqual({ severity: "Critical" }));
    await expect(args.onSearchChange).toHaveBeenCalledTimes(2);
  },
};

export const FilterChanges: Story = {
  decorators: seeded("runtimeDefault"),
  play: async ({ canvasElement, args, step }) => {
    const canvas = within(canvasElement);
    await findingsTable(canvasElement);

    await step("Level options", async () => {
      await expect(await optionNames(canvasElement, "Level")).toEqual(["Code", "Image", "Runtime"]);
    });

    await step("Namespace options", async () => {
      const names = await optionNames(canvasElement, "Namespace");
      // Environment places first, then the others, with the place of a cluster that has no Stage among them.
      await expect(names.indexOf(DEV_NAMESPACE_OPTION)).toBeGreaterThanOrEqual(0);
      await expect(names.indexOf(DEV_NAMESPACE_OPTION)).toBeLessThan(names.indexOf(NON_STAGE_NAMESPACE_OPTION));
      await expect(names.indexOf(PROD_NAMESPACE_OPTION)).toBeLessThan(names.indexOf(NON_STAGE_NAMESPACE_OPTION));
    });

    await step("Namespace", async () => {
      await pickOption(canvasElement, "Namespace", DEV_NAMESPACE_OPTION);
      await expect(barControl(canvas, "Namespace")).toHaveTextContent(DEV_NAMESPACE_OPTION);
      await expectClear(canvas, true);

      // The option that is picked is picked again: the Namespace is cleared.
      await pickOption(canvasElement, "Namespace", DEV_NAMESPACE_OPTION);
      await expect(barControl(canvas, "Namespace")).toHaveTextContent("Select namespace");
      await expectClear(canvas, false);
    });

    await step("Severity", async () => {
      await pickOption(canvasElement, "Severity", "Critical");
      await expect(barControl(canvas, "Severity")).toHaveTextContent("Critical");
      await expectClear(canvas, true);
    });

    await step("State", async () => {
      await pickOption(canvasElement, "State", "False positive");
      await expect(barControl(canvas, "State")).toHaveTextContent("False positive");
    });

    await step("Search", async () => {
      await userEvent.type(barControl(canvas, "Search"), "argo");
      await expect(barControl(canvas, "Search")).toHaveValue("argo");
    });

    await step("Clear", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
      await expect(barControl(canvas, "Search")).toHaveValue("");
      await expect(barControl(canvas, "Severity")).toHaveTextContent("All severities");
      await expect(barControl(canvas, "State")).toHaveTextContent("Active");
      await expectClear(canvas, false);
    });

    await expect(args.onSearchChange).not.toHaveBeenCalled();
  },
};

export const LevelRules: Story = {
  decorators: seeded("runtimeDefault"),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await findingsTable(canvasElement);

    await step("Image shows the Project in place of the Namespace", async () => {
      await pickOption(canvasElement, "Namespace", DEV_NAMESPACE_OPTION);
      await pickOption(canvasElement, "Level", "Image");
      await waitFor(() => expect(barLabels(canvasElement)).toEqual(PROJECT_BAR_LABELS));
      await expect(canvas.queryByRole("combobox", { name: "Namespace" })).not.toBeInTheDocument();
      await expect(barControl(canvas, "Project")).toHaveTextContent("Select project");
      // The Namespace went with its control: Clear has nothing left to clear but the Level.
      await expectClear(canvas, true);
      await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);
    });

    await step("Mitigated is lost on the way to Runtime, and so is the Project", async () => {
      await pickOption(canvasElement, "Project", "test-go-app");
      await pickOption(canvasElement, "State", "Mitigated");
      await pickOption(canvasElement, "Level", "Runtime");
      await waitFor(() => expect(barLabels(canvasElement)).toEqual(RUNTIME_BAR_LABELS));
      await expect(barControl(canvas, "State")).toHaveTextContent("Active");
      await expectClear(canvas, false);

      // The Project is gone from the form, not only from the bar: back at Image it is not picked.
      await pickOption(canvasElement, "Level", "Image");
      await waitFor(() => expect(barLabels(canvasElement)).toEqual(PROJECT_BAR_LABELS));
      await expect(barControl(canvas, "Project")).toHaveTextContent("Select project");
    });
  },
};

export const RuntimeWorkloadNamespace: Story = {
  decorators: seeded("runtimeWorkloadNamespace", "/?namespace=krci-demo-dev"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);
    const { total, findings } = recordedData("runtimeWorkloadNamespace");
    const rows = bodyRows(table);

    // A drill-down link carries the cluster too, and a namespace of one cluster is the same place without it.
    await expect(barControl(canvas, "Namespace")).toHaveTextContent(DEV_NAMESPACE_OPTION);
    await expectClear(canvas, true);
    await expect(rows).toHaveLength(findings.length);
    await expect(canvas.getByText(`1-${findings.length} of ${total}`)).toBeVisible();
    // The Environment demo / dev deploys to this namespace.
    await expect(table.getAllByText("in-cluster / krci-demo-dev")).toHaveLength(rows.length);
    await expect(table.getAllByRole("link", { name: STAGE_LINK })).toHaveLength(rows.length);
    await expect(table.queryByText(/argocd/)).not.toBeInTheDocument();
  },
};

export const RuntimeRemotePlace: Story = {
  decorators: seeded("runtimeRemotePlace", "/?namespace=krci-demo-prod&cluster=remote-cluster"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);
    const rows = bodyRows(table);

    await expect(rows).toHaveLength(recordedData("runtimeRemotePlace").findings.length);
    await expect(table.getAllByText("remote-cluster / krci-demo-prod")).toHaveLength(rows.length);
    await expect(table.getAllByRole("link", { name: "Environment demo / prod" })).toHaveLength(rows.length);
    await expect(table.getAllByRole("link", { name: DEV_CODEBASE_LINK })).toHaveLength(rows.length);

    await expect(barControl(canvas, "Namespace")).toHaveTextContent(PROD_NAMESPACE_OPTION);
    await expectClear(canvas, true);
  },
};

export const RuntimeSeverityCritical: Story = {
  decorators: seeded("runtimeSeverityCritical", "/?severity=Critical"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);

    await expect(barControl(canvas, "Severity")).toHaveTextContent("Critical");
    await expect(await optionNames(canvasElement, "Severity")).toEqual([
      "All severities",
      "Critical",
      "High",
      "Medium",
      "Low",
      "Info",
    ]);
    await expect(bodyRows(table)).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(
      canvas.getByText(`1-${PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${recordedData("runtimeSeverityCritical").total}`)
    ).toBeVisible();
    await expect(table.getAllByText("Critical")).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(table.queryByText("High")).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(barControl(canvas, "Severity")).toHaveTextContent("All severities");
    await expectClear(canvas, false);
  },
};

export const RuntimeFalsePositive: Story = {
  decorators: seeded("runtimeFalsePositive", "/?state=falsePositive"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);
    const { total, findings } = recordedData("runtimeFalsePositive");

    await expect(barControl(canvas, "State")).toHaveTextContent("False positive");
    await expect(bodyRows(table)).toHaveLength(findings.length);
    await expect(canvas.getByText(`1-${findings.length} of ${total}`)).toBeVisible();

    // The recorded finding is false positive and mitigated, as DefectDojo marks it: the row shows False positive only.
    const row = await findingRow(canvasElement, "CVE-2026-111497 Libbrotli1 1.2.0-3build1");
    await expect(row.getByText("False positive")).toBeVisible();
    await expect(row.queryByText("Mitigated")).not.toBeInTheDocument();
    await expect(row.getByText("in-cluster / argocd")).toBeVisible();
  },
};

export const RuntimeSearchByVulnerabilityId: Story = {
  decorators: seeded("runtimeVulnerabilityId", "/?search=CVE-2026-77459"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);
    const { findings } = recordedData("runtimeVulnerabilityId");

    await expect(barControl(canvas, "Search")).toHaveValue("CVE-2026-77459");
    await expectClear(canvas, true);
    await expect(bodyRows(table)).toHaveLength(findings.length);
    await expect(table.getAllByText("CVE-2026-77459")).toHaveLength(findings.length);

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(barControl(canvas, "Search")).toHaveValue("");
  },
};

export const RuntimeSearchByComponent: Story = {
  decorators: seeded("runtimeComponent", "/?search=github.com/argo"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);
    const { findings } = recordedData("runtimeComponent");

    await expect(barControl(canvas, "Search")).toHaveValue("github.com/argo");
    await expect(bodyRows(table)).toHaveLength(findings.length);
    await expect(table.getAllByText("github.com/argoproj/argo-cd/v3")).toHaveLength(findings.length);
  },
};

export const RuntimeNoMatch: Story = {
  decorators: seeded("runtimeNoMatch", "/?search=CVE-1999-0001"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The recording answers state "data" with total 0: a filter matched no finding.
    await expectNoMatch(canvas, "No findings match the filters.");
    await expect(canvas.queryByRole("table", { name: "Vulnerability findings" })).not.toBeInTheDocument();
    await expect(canvas.queryByText("No scan data")).not.toBeInTheDocument();
    await expect(canvas.queryByText(/No active findings/)).not.toBeInTheDocument();
    await expect(canvas.queryByText("Rows per page:")).not.toBeInTheDocument();

    await expect(barControl(canvas, "Search")).toHaveValue("CVE-1999-0001");
    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(barControl(canvas, "Search")).toHaveValue("");
  },
};

export const RuntimeNoScanData: Story = {
  decorators: seeded("runtimeNoScanData", "/?namespace=gone&cluster=no-such-cluster"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("No scan data")).toBeVisible();
    await expect(
      canvas.getByText("The security operator has not reported vulnerability findings for this installation.")
    ).toBeVisible();
    await expect(canvas.queryByRole("table", { name: "Vulnerability findings" })).not.toBeInTheDocument();
    await expect(canvas.queryByText("No findings")).not.toBeInTheDocument();

    // A namespace that the scope does not list shows as it was given.
    await expect(barControl(canvas, "Namespace")).toHaveTextContent("gone");
  },
};

export const ImageDefault: Story = {
  decorators: seeded("imageDefault", "/?level=image"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);

    await expect(barLabels(canvasElement)).toEqual(PROJECT_BAR_LABELS);
    await expect(barControl(canvas, "Level")).toHaveTextContent("Image");
    await expect(barControl(canvas, "Project")).toHaveTextContent("Select project");
    await expect(canvas.queryByRole("combobox", { name: "Namespace" })).not.toBeInTheDocument();
    await expect(bodyRows(table)).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(
      canvas.getByText(`1-${PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${recordedData("imageDefault").total}`)
    ).toBeVisible();
    await expect(await optionNames(canvasElement, "State")).toEqual(ALL_STATE_LABELS);

    const openssl = await findingRow(canvasElement, "CVE-2099-1001 Openssl 3.3.1-r0");
    await expect(
      openssl.getByText("main · gitlab.127.0.0.1.nip.io:5050/krci/test-go-app:main-20261123-090000")
    ).toBeVisible();
    await expect(openssl.getByRole("link", { name: DEV_CODEBASE_LINK })).toHaveAttribute(
      "href",
      expect.stringContaining(`${CODEBASE_PATH}?tab=findings`)
    );
    await expect(canvas.queryByRole("link", { name: /^Environment / })).not.toBeInTheDocument();
  },
};

export const ImageCodebase: Story = {
  decorators: seeded("imageCodebase", "/?level=image&codebase=test-go-app"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);
    const { findings } = recordedData("imageCodebase");

    await expect(barControl(canvas, "Project")).toHaveTextContent("test-go-app");
    await expect(bodyRows(table)).toHaveLength(findings.length);
    await expect(table.getAllByRole("link", { name: DEV_CODEBASE_LINK })).toHaveLength(findings.length);
    await expect(table.queryByRole("link", { name: "Security findings of krci-gitops" })).not.toBeInTheDocument();
  },
};

export const CodeDefault: Story = {
  decorators: seeded("codeDefault", "/?level=code"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);
    const { total, findings } = recordedData("codeDefault");

    await expect(barControl(canvas, "Level")).toHaveTextContent("Code");
    await expect(bodyRows(table)).toHaveLength(findings.length);
    await expect(canvas.getByText(`1-${findings.length} of ${total}`)).toBeVisible();

    await expect(table.getByRole("columnheader", { name: "Location" })).toBeVisible();
    for (const name of ["Vulnerability", "Component", "Fix"]) {
      await expect(table.queryByRole("columnheader", { name })).not.toBeInTheDocument();
    }
    const md5 = await findingRow(canvasElement, "go.lang.security.audit.crypto.use_of_weak_crypto.use-of-md5");
    await expect(md5.getByText("internal/auth/login.go:12")).toBeVisible();
    await expect(md5.getByText("feature-login")).toBeVisible();
    await expect(md5.getByRole("link", { name: DEV_CODEBASE_LINK })).toBeVisible();
  },
};

export const NotConfigured: Story = {
  decorators: seededWith(recordedUnavailable("notConfigured")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("DefectDojo is not connected")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Learn more/ })).toHaveAttribute(
      "href",
      expect.stringContaining("defectdojo")
    );
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(barLabels(canvasElement)).toEqual(RUNTIME_BAR_LABELS);
    await expect(barControl(canvas, "Level")).toBeEnabled();
    await expect(barControl(canvas, "Namespace")).toBeEnabled();
  },
};

export const Unreachable: Story = {
  decorators: seededWith(recordedUnavailable("unreachable")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const alert = await canvas.findByRole("alert");
    await expect(within(alert).getByText("DefectDojo is unreachable")).toBeVisible();
    await expect(within(alert).getByText("Vulnerabilities cannot be loaded.")).toBeVisible();
    // The page asks again on mount, as it does after an outage; the button is off while it does.
    await waitFor(() => expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled());
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(alert).not.toHaveTextContent(/https?:|token/i);
    await expect(barLabels(canvasElement)).toEqual(RUNTIME_BAR_LABELS);
    await expect(barControl(canvas, "Level")).toBeEnabled();
  },
};

export const KubernetesReadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders({ contentWrapper: VulnerabilityFilter })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const alert = await canvas.findByRole("alert");
    await expect(within(alert).getByText("Failed to load security findings")).toBeVisible();
    await expect(within(alert).getByText(FORBIDDEN_MESSAGE)).toBeVisible();
    await waitFor(() => expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled());
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
    await expect(barLabels(canvasElement)).toEqual(RUNTIME_BAR_LABELS);
    await expect(barControl(canvas, "Level")).toBeEnabled();
  },
};

export const RuntimeTriagedTruncatedSynthetic: Story = {
  decorators: seededWith(syntheticTruncatedTriaged(), "/?state=falsePositive"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await findingsTable(canvasElement);

    await expect(
      canvas.getByText(
        `The list holds the ${SYNTHETIC_TRIAGED_TOTAL} most severe findings of this state; DefectDojo has more.`
      )
    ).toBeVisible();
    await expect(bodyRows(table)).toHaveLength(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
    await expect(canvas.getByText(`1-${PLATFORM_LIST_DEFAULT_PAGE_SIZE} of ${SYNTHETIC_TRIAGED_TOTAL}`)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Next page" })).toBeEnabled();
  },
};

export const RuntimeNoActiveFindingsSynthetic: Story = {
  decorators: seededWith(syntheticNoActiveFindings()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("No findings")).toBeVisible();
    await expect(canvas.getByText("No active findings.")).toBeVisible();
    await expect(canvas.queryByText("No findings match the filters.")).not.toBeInTheDocument();
    await expect(canvas.queryByText("No scan data")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("table", { name: "Vulnerability findings" })).not.toBeInTheDocument();
  },
};
