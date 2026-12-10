// Data: answers of the procedures recorded on the testbed (see __fixtures__/seed.ts). The stories named "... Synthetic"
// use data derived from the recording (see __fixtures__/synthetic.ts): the testbed lacks those states.
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { DEFECTDOJO_MAX_PAGE_SIZE, type DefectDojoLevel, type ScanFindings } from "@my-project/shared";
import type { AppRouter } from "@my-project/trpc";
import { createTRPCClient, type OperationResultEnvelope, type TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import { TRPCContext } from "@/core/providers/trpc/context";
import { SecurityFindingsTab } from ".";
import { scanFindingsKey } from "./hooks/useScanFindings";
import { recordedCodebase, seedCodebaseFindings, TESTBED_NAMESPACE, type RecordedCodebase } from "./__fixtures__/seed";
import {
  SYNTHETIC_COMPONENT_COUNT,
  syntheticAllClean,
  syntheticAllNotRunning,
  syntheticCoreVolume,
  syntheticCustomNamespace,
  syntheticFindings,
  syntheticFindingsPage,
  syntheticOtherImages,
  syntheticTestGoApp,
} from "./__fixtures__/synthetic";

const OWN_IMAGE = "gitlab.127.0.0.1.nip.io:5050/krci/test-go-app";
const GITOPS_IMAGE = "gitlab.127.0.0.1.nip.io:5050/krci/krci-gitops";
/** The table of the own image's Trivy scan, which shares its image with a Grype scan and so is named by its scanner. */
const OWN_TRIVY_FINDINGS = `Findings of ${OWN_IMAGE}, Trivy Scan, on branch main`;
const BUILT_TAG = "main-20261123-090000";
const PROD_TAG = "0.9.0";
const DEV = "demo / dev";
const PROD = "demo / prod";

const meta = {
  title: "Platform/Codebases/SecurityFindingsTab",
  component: SecurityFindingsTab,
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
  args: { codebaseName: "test-go-app", namespace: TESTBED_NAMESPACE, focus: null },
} satisfies Meta<typeof SecurityFindingsTab>;

export default meta;
type Story = StoryObj<typeof meta>;

function seededWith(codebaseName: string, recorded: RecordedCodebase) {
  return [withAppProviders({ seedQueryCache: seedCodebaseFindings(codebaseName, recorded) })];
}

const seeded = (codebaseName: string, scenario: Parameters<typeof recordedCodebase>[0]) =>
  seededWith(codebaseName, recordedCodebase(scenario));

/** The card of a level's table. */
const levelTable = (canvasElement: HTMLElement, level: DefectDojoLevel) =>
  within(canvasElement).findByTestId(`level-table-${level}`);

/** The first row of a level's table that holds every text. */
async function rowOf(canvasElement: HTMLElement, level: DefectDojoLevel, ...texts: string[]) {
  const table = await levelTable(canvasElement, level);
  const row = within(table)
    .getAllByRole("row")
    .find((candidate) => texts.every((text) => within(candidate).queryAllByText(text).length > 0));
  if (!row) throw new Error(`No ${level} row of ${texts.join(", ")}`);
  return row;
}

/** Opens a row: its first button is the expand toggle of the table. */
async function expand(row: HTMLElement) {
  await userEvent.click(within(row).getAllByRole("button")[0]);
}

async function openBuiltVersusRunning(canvasElement: HTMLElement, ...row: string[]) {
  await expand(await rowOf(canvasElement, "image", ...(row.length > 0 ? row : [OWN_IMAGE, "Trivy Scan"])));
  await userEvent.click(await within(canvasElement).findByRole("tab", { name: "Built vs running" }));
  return within(canvasElement).findByRole("tabpanel", { name: "Built vs running" });
}

/** The cards of the running side, in their order. */
const runningCards = (panel: HTMLElement) => within(panel).queryAllByRole("group", { name: /^Running in / });

/** A tRPC client that answers every call with `answer`: what a scan row gets when it opens its findings. */
function answeringWith(answer: ScanFindings): Decorator {
  const client = createTRPCClient<AppRouter>({
    links: [
      () => () =>
        observable<OperationResultEnvelope<unknown, TRPCClientError<AppRouter>>, TRPCClientError<AppRouter>>(
          (observer) => {
            observer.next({ result: { type: "data", data: answer } });
            observer.complete();
          }
        ),
    ],
  });

  return (Story) => (
    <TRPCContext.Provider value={client}>
      <Story />
    </TRPCContext.Provider>
  );
}

/** The scroll of the page by a reveal: `revealElement` scrolls the page's scroller, never calling `scrollIntoView`. */
let scrolledTo: ReturnType<typeof spyOn> | undefined;
const trackScrolling = () => {
  scrolledTo = spyOn(Element.prototype, "scrollTo");
  return () => scrolledTo?.mockRestore();
};

const cardOf = (canvasElement: HTMLElement, level: DefectDojoLevel) =>
  within(within(canvasElement).getByTestId(`level-card-${level}`));

export const Data: Story = {
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("level-card-code");

    // The cards: a verdict and a caption each, no row and no scanner name.
    await expect(cardOf(canvasElement, "code").getByRole("link", { name: /^default branch: Clean, / })).toBeVisible();
    await expect(cardOf(canvasElement, "image").getByRole("link")).toHaveAccessibleName(
      "most severe scan · default branch: Critical 1, Image scans of test-go-app"
    );
    await expect(cardOf(canvasElement, "runtime").getByText("most severe of 2 Environments")).toBeVisible();
    await expect(cardOf(canvasElement, "runtime").getByText("1 secret")).toBeVisible();

    // A card's link has no underline, at rest or on hover: the cards turn the chip links' hover decoration off.
    const imageLink = cardOf(canvasElement, "image").getByRole("link");
    await userEvent.hover(imageLink);
    await expect(getComputedStyle(imageLink).textDecorationLine).toBe("none");
    await expect(getComputedStyle(imageLink).getPropertyValue("--chip-link-decoration").trim()).toBe("none");
    for (const level of ["code", "image", "runtime"] as const) {
      await expect(canvas.getByTestId(`level-card-${level}`)).not.toHaveTextContent(/Trivy|Grype|Semgrep|Gitleaks/);
    }

    // The rows: Code by report kind; Image by image, the scanner where two scans share it.
    const code = within(await levelTable(canvasElement, "code"));
    await expect(code.getByText("Vulnerabilities")).toBeVisible();
    await expect(code.getByText("Exposed secrets")).toBeVisible();
    await expect(within(await levelTable(canvasElement, "image")).getAllByText("Trivy Scan")).toHaveLength(2);
    await expect(canvas.getByRole("button", { name: "1 other branch of the Code scans" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );

    // The own image opens on its findings; Built vs running opens in view, with no ring.
    const panel = await openBuiltVersusRunning(canvasElement);
    await waitFor(() => {
      const { top } = panel.getBoundingClientRect();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(window.innerHeight);
    });
    await expect(panel).not.toHaveClass("ring-2");
    await expect(within(panel).getByRole("link", { name: `Environment ${DEV}` })).toBeVisible();
  },
};

export const OtherBranches: Story = {
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const code = within(await levelTable(canvasElement, "code"));
    await expect(code.queryByText("feature-x")).not.toBeInTheDocument();

    await userEvent.click(code.getByRole("button", { name: "1 other branch of the Code scans" }));

    // The rows of the other branch join the table, its branch in the Branch column.
    await expect(await code.findAllByText("feature-x")).toHaveLength(2);
    await expect(code.getByRole("button", { name: "1 other branch of the Code scans" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await expect(code.queryByRole("button", { name: "Show more branches" })).not.toBeInTheDocument();
  },
};

export const OtherBranchesFailed: Story = {
  name: "Other Branches Failed Synthetic",
  decorators: [
    withFailingTrpc("DefectDojo did not answer"),
    withAppProviders({
      seedQueryCache: seedCodebaseFindings("test-go-app", { ...recordedCodebase("testGoApp"), branchFindings: [] }),
    }),
  ],
  play: async ({ canvasElement }) => {
    const code = within(await levelTable(canvasElement, "code"));

    await userEvent.click(code.getByRole("button", { name: "1 other branch of the Code scans" }));

    await expect(await code.findByText("Other branches cannot be loaded.")).toBeVisible();
    await expect(code.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(code.queryByText("feature-x")).not.toBeInTheDocument();
  },
};

export const Clean: Story = {
  name: "Clean Synthetic",
  decorators: seededWith("test-go-app", syntheticAllClean()),
  play: async ({ canvasElement }) => {
    for (const level of ["code", "image", "runtime"] as const) {
      await expect(await cardOf(canvasElement, level).findByText("Clean")).toBeVisible();
    }
    await expect(cardOf(canvasElement, "runtime").getByText("every Environment")).toBeVisible();
    await expect(within(await levelTable(canvasElement, "image")).getAllByText("Clean").length).toBeGreaterThan(0);

    // A clean row opens on no active finding.
    await expand(await rowOf(canvasElement, "image", OWN_IMAGE, "Trivy Scan"));
    await expect(await within(canvasElement).findByText(/No active findings/)).toBeVisible();
  },
};

export const NoScanData: Story = {
  args: { codebaseName: "krci-gitops" },
  decorators: seeded("krci-gitops", "krciGitops"),
  play: async ({ canvasElement }) => {
    const runtime = cardOf(canvasElement, "runtime");
    await expect(await runtime.findByText("No scan data")).toBeVisible();
    await expect(
      runtime.getByText("The security operator has not reported Runtime findings for this project.")
    ).toBeVisible();
    await expect(runtime.queryByRole("link")).not.toBeInTheDocument();
    await expect(
      within(await levelTable(canvasElement, "runtime")).getByText(/The project is not deployed to any Environment\./)
    ).toBeVisible();
  },
};

export const NotRunning: Story = {
  name: "Not Running Synthetic",
  decorators: seededWith("test-go-app", syntheticTestGoApp(syntheticAllNotRunning)),
  play: async ({ canvasElement }) => {
    const runtime = cardOf(canvasElement, "runtime");
    await expect(await runtime.findByText("Not running")).toBeVisible();
    await expect(runtime.getByText("every Environment")).toBeVisible();
    await expect(runtime.queryByRole("link")).not.toBeInTheDocument();
  },
};

export const NotConfigured: Story = {
  decorators: seeded("test-go-app", "notConfigured"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("DefectDojo is not connected")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Learn more/ })).toBeVisible();
    await expect(canvas.queryByRole("table")).not.toBeInTheDocument();
  },
};

export const Unreachable: Story = {
  decorators: seeded("test-go-app", "unreachable"),
  play: async ({ canvasElement }) => {
    const alert = await within(canvasElement).findByRole("alert");
    await expect(within(alert).getByText("DefectDojo is unreachable")).toBeVisible();
    await waitFor(() => expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled());
    await expect(within(canvasElement).queryByRole("table")).not.toBeInTheDocument();
  },
};

const FORBIDDEN_MESSAGE = "Kubernetes API request failed: 403 Forbidden. codebases is forbidden for this user";

export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders()],
  play: async ({ canvasElement }) => {
    const alert = await within(canvasElement).findByRole("alert");
    await expect(within(alert).getByText("Failed to load security findings")).toBeVisible();
    await expect(within(alert).getByText(FORBIDDEN_MESSAGE)).toBeVisible();
    await waitFor(() => expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled());
  },
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), withAppProviders()],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("table")).not.toBeInTheDocument();
    await expect(within(canvasElement).queryByTestId("level-card-code")).not.toBeInTheDocument();
  },
};

const coreVolume = syntheticCoreVolume();

export const CoreVolume: Story = {
  name: "Core Volume Synthetic",
  decorators: seededWith("test-go-app", coreVolume),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    if (coreVolume.summary.state !== "data") throw new Error("The volume fixture holds no data");
    const { otherBranches, levels } = coreVolume.summary;
    const environments = levels.runtime.environments.length;

    await expect(
      await canvas.findByRole("button", { name: `${otherBranches.length} other branches of the Image scans` })
    ).toBeVisible();
    const image = within(await levelTable(canvasElement, "image"));
    await expect(image.getAllByRole("row")).toHaveLength(1 + levels.image.scans.length);
    const runtime = within(await levelTable(canvasElement, "runtime"));
    await expect(runtime.getAllByRole("link", { name: /^Environment / })).toHaveLength(environments);
    await expect(
      cardOf(canvasElement, "runtime").getByText(`most severe of ${environments} Environments`)
    ).toBeVisible();

    // A page of other branches joins the table, and more follow.
    await userEvent.click(
      canvas.getByRole("button", { name: `${otherBranches.length} other branches of the Image scans` })
    );
    await waitFor(() => expect(image.getAllByRole("row")).toHaveLength(1 + levels.image.scans.length + 10));
    await expect(
      within(await levelTable(canvasElement, "image")).getByRole("button", { name: "Show more branches" })
    ).toBeVisible();
  },
};

export const EnvironmentArrival: Story = {
  args: { focus: { cdPipeline: "demo", stage: "prod" } },
  beforeEach: trackScrolling,
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, "runtime", PROD);

    // The rows of the Environment are brought into view by one scroll of the page, and nothing marks them.
    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      const { top, bottom } = row.getBoundingClientRect();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(window.innerHeight);
    });
    await expect(row).not.toHaveAttribute("aria-current");
    await expect(row.className).not.toMatch(/ring|bg-primary/);
  },
};

export const EnvironmentWithoutScanDataInFocus: Story = {
  args: { focus: { cdPipeline: "demo", stage: "qa" } },
  beforeEach: trackScrolling,
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    // demo / qa has no runtime test: its one row is brought into view.
    const row = await rowOf(canvasElement, "runtime", "demo / qa");
    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(row.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight));
    await expect(canvasElement.querySelectorAll("[aria-current]")).toHaveLength(0);
  },
};

export const UnknownEnvironmentInFocus: Story = {
  args: { focus: { cdPipeline: "demo", stage: "shadow" } },
  beforeEach: trackScrolling,
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    // demo / shadow names no Environment of the project: nothing scrolls and nothing is marked.
    await rowOf(canvasElement, "runtime", DEV);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(scrolledTo).not.toHaveBeenCalled();
    await expect(canvasElement.querySelectorAll("[aria-current]")).toHaveLength(0);
  },
};

export const CustomNamespace: Story = {
  name: "Custom Namespace Synthetic",
  decorators: seededWith("test-go-app", syntheticFindings(syntheticCustomNamespace)),
  play: async ({ canvasElement }) => {
    const row = within(await rowOf(canvasElement, "runtime", "demo / shadow"));

    // The Environment is joined by its namespace, which is not named after it.
    await expect(row.getByText("in-cluster / team-sandbox")).toBeVisible();
    await expect(row.getByRole("link", { name: "Environment demo / shadow" })).toBeVisible();
  },
};

export const ImageFindings: Story = {
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expand(await rowOf(canvasElement, "image", OWN_IMAGE, "Trivy Scan"));
    const table = within(await canvas.findByRole("table", { name: /^Findings of / }));

    // An id of an active finding opens the Vulnerabilities list at the Image level; the icon opens DefectDojo.
    const link = table.getAllByRole("link", { name: /, Vulnerabilities list at the Image level$/ })[0];
    await expect(link.getAttribute("href")).toContain("level=image");
    await expect(table.getAllByRole("link", { name: /opens DefectDojo in a new tab/ }).length).toBeGreaterThan(0);
  },
};

export const TriagedFindings: Story = {
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expand(await rowOf(canvasElement, "image", OWN_IMAGE, "Trivy Scan"));
    await userEvent.click(await canvas.findByRole("switch", { name: "Show triaged (5)" }));

    // 4 active and 5 triaged findings under the header; a triaged one is marked with its state.
    const table = within(await canvas.findByRole("table", { name: OWN_TRIVY_FINDINGS }));
    await waitFor(() => expect(table.getAllByRole("row")).toHaveLength(10));
    await expect(table.getAllByText("Mitigated").length).toBeGreaterThan(0);
  },
};

export const NoFindingsMatchTheFilter: Story = {
  args: { codebaseName: "krci-gitops" },
  decorators: seeded("krci-gitops", "krciGitops"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expand(await rowOf(canvasElement, "image", GITOPS_IMAGE));
    await expect(await canvas.findByRole("table", { name: /^Findings of / })).toBeVisible();

    // The scan holds findings, none of them Critical.
    await userEvent.click(canvas.getByRole("button", { name: "Critical" }));

    await expect(await canvas.findByText("No findings match the filters.")).toBeVisible();
    await expect(canvas.queryByRole("table", { name: /^Findings of / })).not.toBeInTheDocument();
    await expect(canvas.queryByText(/No active findings/)).not.toBeInTheDocument();
  },
};

const withoutFindingPages = (recorded: RecordedCodebase): RecordedCodebase => ({ ...recorded, scanFindings: [] });

export const FindingsUnreachable: Story = {
  decorators: [
    answeringWith({ state: "unreachable" }),
    ...seededWith("test-go-app", withoutFindingPages(recordedCodebase("testGoApp"))),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const row = await rowOf(canvasElement, "image", OWN_IMAGE, "Trivy Scan");
    await expand(row);

    // Only the expansion fails: the table and its rows stay.
    const alert = await canvas.findByRole("alert");
    await expect(within(alert).getByText("DefectDojo is unreachable")).toBeVisible();
    await expect(within(alert).getByText(/Findings cannot be loaded/)).toBeVisible();
    await expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled();
    await expect(canvas.queryByRole("table", { name: OWN_TRIVY_FINDINGS })).not.toBeInTheDocument();
    await expect(row).toBeVisible();
  },
};

export const FindingsNoScanData: Story = {
  decorators: [
    answeringWith({ state: "noScanData" }),
    ...seededWith("test-go-app", withoutFindingPages(recordedCodebase("testGoApp"))),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expand(await rowOf(canvasElement, "image", OWN_IMAGE, "Trivy Scan"));

    await expect(await canvas.findByText("DefectDojo holds no data for this scan any more.")).toBeVisible();
    await expect(canvas.queryByRole("table", { name: OWN_TRIVY_FINDINGS })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const CodeFindings: Story = {
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expand(await rowOf(canvasElement, "code", "Vulnerabilities"));
    await canvas.findByText(/No active findings/);
    // A Code scan holds rules, not vulnerability ids: no link to the Vulnerabilities list.
    await expect(canvas.queryByRole("link", { name: /Vulnerabilities list/ })).not.toBeInTheDocument();
  },
};

export const RuntimeFindings: Story = {
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expand(await rowOf(canvasElement, "runtime", "test-go-app", DEV));
    const table = within(
      await canvas.findByRole("table", { name: `Findings of test-go-app in ${DEV}, vulnerabilities` })
    );
    await expect(
      table.getAllByRole("link", { name: /, Vulnerabilities list at the Runtime level$/ }).length
    ).toBeGreaterThan(0);

    // The secrets of the container are their own report, with no vulnerability link.
    await userEvent.click(canvas.getByRole("tab", { name: /^Exposed secrets/ }));
    const secrets = within(
      await canvas.findByRole("table", { name: `Findings of test-go-app in ${DEV}, exposed secrets` })
    );
    await expect(secrets.queryByRole("link", { name: /Vulnerabilities list/ })).not.toBeInTheDocument();
  },
};

export const BuiltVersusRunningComponents: Story = {
  name: "Built Versus Running Components Synthetic",
  decorators: (() => {
    const recorded = recordedCodebase("testGoApp");
    const built =
      recorded.summary.state === "data"
        ? recorded.summary.levels.image.scans.find((scan) => scan.ownImage && scan.ref.scanner === "Trivy Scan")
        : undefined;
    if (!built) throw new Error("The recording of test-go-app holds no own Trivy scan");

    return [
      withAppProviders({
        seedQueryCache: (queryClient) => {
          seedCodebaseFindings("test-go-app", recorded)(queryClient);
          queryClient.setQueryData(
            scanFindingsKey({
              namespace: TESTBED_NAMESPACE,
              name: "test-go-app",
              scan: built.ref,
              showTriaged: false,
              page: 0,
              pageSize: DEFECTDOJO_MAX_PAGE_SIZE,
            }),
            syntheticFindingsPage(DEFECTDOJO_MAX_PAGE_SIZE + 30)
          );
        },
      }),
    ];
  })(),
  play: async ({ canvasElement }) => {
    const panel = within(await openBuiltVersusRunning(canvasElement));
    const builtLabel = `Built image, ${OWN_IMAGE}, Trivy Scan, on branch main`;

    await userEvent.click(panel.getByRole("button", { name: `Show components of ${builtLabel}` }));
    const groups = within(await panel.findByRole("list", { name: `Components with findings, ${builtLabel}` }));
    await expect(groups.getAllByRole("listitem")).toHaveLength(SYNTHETIC_COMPONENT_COUNT);
    await expect(
      panel.getByText(
        `Grouped from the ${DEFECTDOJO_MAX_PAGE_SIZE} most severe of ${DEFECTDOJO_MAX_PAGE_SIZE + 30} active findings.`
      )
    ).toBeVisible();

    // An id in the list opens the Vulnerabilities list at the Image level with the id in Search.
    await userEvent.click(groups.getAllByRole("button", { name: /^Show findings of / })[0]);
    const link = (await groups.findAllByRole("link", { name: /, Vulnerabilities list at the Image level$/ }))[0];
    await expect(link.getAttribute("href")).toMatch(/level=image/);
    await expect(link.getAttribute("href")).toMatch(/search=CVE-2098-/);

    await userEvent.click(panel.getByRole("button", { name: `Hide components of ${builtLabel}` }));
    await expect(panel.getByRole("button", { name: `Show components of ${builtLabel}` })).toBeVisible();
  },
};

export const BuiltVersusRunningDifferentTag: Story = {
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const panel = await openBuiltVersusRunning(canvasElement);

    // demo / prod runs another tag than the build; the worker (another image, not running) has no card.
    const prod = within(within(panel).getByRole("group", { name: new RegExp(`^Running in ${PROD}:`) }));
    await expect(prod.getByText("Different image tags")).toBeVisible();
    await expect(prod.getByText(`Built ${BUILT_TAG}, running ${PROD_TAG}`)).toBeVisible();
    await expect(prod.queryByText("Same image tag")).not.toBeInTheDocument();
    await expect(runningCards(panel)).toHaveLength(2);
    await expect(within(panel).queryByText("deployment.worker / worker")).not.toBeInTheDocument();
  },
};

export const BuiltVersusRunningFocusFirst: Story = {
  args: { focus: { cdPipeline: "demo", stage: "prod" } },
  decorators: seeded("test-go-app", "testGoApp"),
  play: async ({ canvasElement }) => {
    const panel = await openBuiltVersusRunning(canvasElement);

    const names = runningCards(panel).map((card) => card.getAttribute("aria-label"));
    await expect(names).toHaveLength(2);
    await expect(names[0]).toMatch(new RegExp(`^Running in ${PROD}:`));
    await expect(names[1]).toMatch(new RegExp(`^Running in ${DEV}:`));
  },
};

export const BuiltVersusRunningNoEnvironment: Story = {
  args: { codebaseName: "krci-gitops" },
  decorators: seeded("krci-gitops", "krciGitops"),
  play: async ({ canvasElement }) => {
    const panel = within(await openBuiltVersusRunning(canvasElement, GITOPS_IMAGE));

    // The project is deployed nowhere.
    await expect(panel.getByText(GITOPS_IMAGE)).toBeVisible();
    await expect(panel.getByText("The project is not deployed to any Environment.")).toBeVisible();
    await expect(panel.queryAllByRole("group", { name: /^Running in / })).toHaveLength(0);
  },
};

export const BuiltVersusRunningNoEnvironmentRunsTheImage: Story = {
  name: "Built Versus Running No Environment Runs The Image Synthetic",
  decorators: seededWith("test-go-app", syntheticTestGoApp(syntheticOtherImages)),
  play: async ({ canvasElement }) => {
    const panel = within(await openBuiltVersusRunning(canvasElement));

    // The Environments exist and run other images.
    await expect(await panel.findByText("No Environment runs this image.")).toBeVisible();
    await expect(panel.queryByText("The project is not deployed to any Environment.")).not.toBeInTheDocument();
    await expect(panel.queryAllByRole("group", { name: /^Running in / })).toHaveLength(0);
  },
};
