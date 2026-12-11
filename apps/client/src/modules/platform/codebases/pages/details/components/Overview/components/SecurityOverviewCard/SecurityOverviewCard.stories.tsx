// Data: answers of `defectDojo.getCodebaseSecurityLine` recorded on the testbed (see Overview/__fixtures__/seed.ts),
// seeded under the key of the line. The stories whose names end in Synthetic use data derived from the recording (see
// Overview/__fixtures__/synthetic.ts): the testbed lacks those states.
// The recording, namespace krci: test-go-app is Clean at Code (last upload Dec 1, 2026) and Critical 1 at Image; it
// runs in demo / dev (High 2 · Info 21 and a Critical secret) and demo / prod (High 2 · Medium 1), last upload Dec 9,
// 2026. krci-gitops is Clean at Code (Nov 23, 2026), High 1 at Image, and runs nowhere.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { DEFECTDOJO_LEVELS, newestDate, type DefectDojoLevel } from "@my-project/shared";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { WithLocation, withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import {
  TESTBED_NAMESPACE,
  levelsOf,
  recorded,
  recordedOutage,
  seedSecurityLine,
  seededStory,
} from "@/modules/platform/codebases/pages/details/components/Overview/__fixtures__/seed";
import {
  CORE_MOST_SEVERE_STAGE,
  CORE_STAGES,
  syntheticClean,
  syntheticCoreVolume,
  syntheticCoreVolumeTenfold,
  syntheticNotRunning,
  syntheticOneEnvironment,
} from "@/modules/platform/codebases/pages/details/components/Overview/__fixtures__/synthetic";
import {
  FORBIDDEN_MESSAGE,
  codebasePath,
  expectNoUnderline,
  expectTooltipOnFocus,
} from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { uploadDate } from "@/modules/platform/security/components/defectdojo/utils";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { HIGH_VOLUME_COUNTS } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { SecurityOverviewCard } from ".";

const TEST_GO_APP = recorded("test-go-app");
const KRCI_GITOPS = recorded("krci-gitops");

/** A Clean chip prints the newest upload of its level, in the browser's locale and time zone. */
const printedDate = (dates: readonly string[]) => uploadDate(newestDate(dates));

const scanDates = (levels: { scans: readonly { date: string }[] }) => levels.scans.map(({ date }) => date);

const RECORDED = levelsOf(TEST_GO_APP);
const CODE_DATE = printedDate(scanDates(RECORDED.code));
const IMAGE_DATE = printedDate(scanDates(RECORDED.image));
const RUNTIME_DATE = printedDate(
  RECORDED.runtime.environments.flatMap(({ containers }) =>
    containers.flatMap((container) => (container.state === "running" ? [container.date] : []))
  )
);
const GITOPS_CODE_DATE = printedDate(scanDates(levelsOf(KRCI_GITOPS).code));

const meta = {
  title: "Platform/Codebases/Security Overview Card",
  component: SecurityOverviewCard,
  tags: ["autodocs"],
  args: { codebase: TEST_GO_APP.input, clusterName: "in-cluster" },
} satisfies Meta<typeof SecurityOverviewCard>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

const DEV = "cdPipeline=demo&stage=dev";

const findingsHref = (codebase: string, environment?: string) =>
  `${codebasePath(TESTBED_NAMESPACE, codebase)}?tab=findings${environment ? `&${environment}` : ""}`;

const segment = (canvas: Scope, level: DefectDojoLevel) => within(canvas.getByTestId(`security-card-${level}`));

/** The links of the card in Tab order, by name and target: its own, then one per level that has a verdict to open. */
async function expectLinks(canvas: Scope, links: readonly (readonly [string, string])[]): Promise<void> {
  await waitFor(() => expect(canvas.getAllByRole("link")).toHaveLength(links.length));
  const found = canvas.getAllByRole("link");
  for (const [index, [name, href]] of links.entries()) {
    await expect(found[index]).toHaveAccessibleName(name);
    await expect(found[index]).toHaveAttribute("href", href);
  }
}

/** The captions are visible, no `title` anywhere, and no scanner name in the card's text or in its link names. */
async function expectCardText(canvasElement: HTMLElement, captions: readonly string[]): Promise<void> {
  const canvas = within(canvasElement);
  for (const caption of captions) {
    await expect(canvas.getByText(caption)).toBeVisible();
  }
  await expect(canvasElement.querySelectorAll("[title]")).toHaveLength(0);
  const names = canvas.queryAllByRole("link").map((link) => link.getAttribute("aria-label") ?? "");
  await expect([canvasElement.textContent ?? "", ...names].join(" ")).not.toMatch(/Semgrep|Gitleaks|Trivy|Grype/);
}

/** A level segment's verdict that is no link: its chip is one tab stop, and focus opens its sentence. */
async function expectInertState(canvas: Scope, level: DefectDojoLevel, name: string, sentence: string) {
  await expect(segment(canvas, level).queryByRole("link")).not.toBeInTheDocument();
  await expectTooltipOnFocus(segment(canvas, level).getByRole("img", { name }), [sentence]);
}

const CARD_LINK = ["Security findings of test-go-app", findingsHref("test-go-app")] as const;

const CODE_LINK = [
  `Code · default branch: Clean, ${CODE_DATE}, security findings of test-go-app`,
  findingsHref("test-go-app"),
] as const;

const IMAGE_LINK = [
  "Image · most severe scan · default branch: Critical 1, security findings of test-go-app",
  findingsHref("test-go-app"),
] as const;

const TEST_GO_APP_LINKS = [
  ["Security findings of test-go-app in demo / dev", findingsHref("test-go-app", DEV)],
  CODE_LINK,
  IMAGE_LINK,
  [
    "Runtime · most severe of 2 Environments: High 2, 1 secret, security findings of test-go-app in demo / dev",
    findingsHref("test-go-app", DEV),
  ],
] as const;

export const Data: Story = {
  ...seededStory(TEST_GO_APP),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectLinks(canvas, TEST_GO_APP_LINKS);
    await expectCardText(canvasElement, [
      "Code · default branch",
      "Image · most severe scan · default branch",
      "Runtime · most severe of 2 Environments",
    ]);
    await expect(segment(canvas, "code").getByText(`· ${CODE_DATE}`)).toBeVisible();
    await expect(canvasElement.querySelectorAll('a[href], button, [tabindex="0"]')).toHaveLength(
      TEST_GO_APP_LINKS.length
    );

    // The pointer opens the tooltip of the Runtime link, over its chips: the figures of demo / prod, the secret of
    // demo / dev, where the link opens the tab.
    const runtime = segment(canvas, "runtime").getByRole("link");
    await userEvent.hover(within(runtime).getByText("High 2"));
    const tooltip = await within(document.body).findByRole("tooltip");
    await expect(tooltip).toHaveTextContent("Vulnerabilities: High 2 · Medium 1 in demo / prod");
    await expect(tooltip).toHaveTextContent("Exposed secrets: Critical 1");
    await expect(tooltip).toHaveTextContent("In demo / dev, the most severe of demo / dev, demo / prod");
    await userEvent.unhover(within(runtime).getByText("High 2"));

    // A synthetic hover sets no :hover; the hover style reads this variable, which the card sets to none.
    for (const link of canvas.getAllByRole("link")) {
      await userEvent.hover(link);
      await expectNoUnderline(link);
      await expect(getComputedStyle(link).getPropertyValue("--chip-link-decoration").trim()).toBe("none");
      await userEvent.unhover(link);
    }
  },
};

export const CleanSynthetic: Story = {
  ...seededStory(syntheticClean),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectLinks(canvas, [
      CARD_LINK,
      CODE_LINK,
      [
        `Image · most severe scan · default branch: Clean, ${IMAGE_DATE}, security findings of test-go-app`,
        findingsHref("test-go-app"),
      ],
      [
        `Runtime · every Environment: Clean, ${RUNTIME_DATE}, security findings of test-go-app`,
        findingsHref("test-go-app"),
      ],
    ]);
    await expectCardText(canvasElement, ["Runtime · every Environment"]);

    // The date is printed: a Clean link has no tooltip to add, though focus would open one at once.
    const link = segment(canvas, "runtime").getByRole("link");
    link.focus();
    await new Promise((resolve) => setTimeout(resolve, CHIP_TOOLTIP_DELAY_MS.card));
    await expect(within(document.body).queryByRole("tooltip")).not.toBeInTheDocument();
    link.blur();
  },
};

export const NoScanData: Story = {
  ...seededStory(KRCI_GITOPS),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectLinks(canvas, [
      ["Security findings of krci-gitops", findingsHref("krci-gitops")],
      [
        `Code · default branch: Clean, ${GITOPS_CODE_DATE}, security findings of krci-gitops`,
        findingsHref("krci-gitops"),
      ],
      [
        "Image · most severe scan · default branch: High 1, security findings of krci-gitops",
        findingsHref("krci-gitops"),
      ],
    ]);
    await expectInertState(
      canvas,
      "runtime",
      "Runtime · every Environment: No scan data",
      "The security operator has not reported Runtime findings for this project."
    );
    await expectCardText(canvasElement, ["Runtime · every Environment"]);
  },
};

export const NotRunningSynthetic: Story = {
  ...seededStory(syntheticNotRunning),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectLinks(canvas, [CARD_LINK, CODE_LINK, IMAGE_LINK]);
    await expectInertState(
      canvas,
      "runtime",
      "Runtime · every Environment: Not running",
      "Findings of stopped containers are not counted."
    );
  },
};

export const OneEnvironmentSynthetic: Story = {
  ...seededStory(syntheticOneEnvironment),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = "Runtime · containers in demo / dev: High 2, 1 secret, security findings of test-go-app in demo / dev";

    await expectCardText(canvasElement, ["Runtime · containers in demo / dev"]);
    const runtime = segment(canvas, "runtime").getByRole("link", { name });
    await expect(runtime).toHaveAttribute("href", findingsHref("test-go-app", DEV));

    runtime.focus();
    const tooltip = await within(document.body).findByRole("tooltip");
    await expect(tooltip).toHaveTextContent("Vulnerabilities: High 2 · Info 21");
    await expect(tooltip).toHaveTextContent("Exposed secrets: Critical 1");
    await expect(tooltip).not.toHaveTextContent("the most severe of");
    runtime.blur();
  },
};

export const CoreVolumeSynthetic: Story = {
  ...seededStory(syntheticCoreVolume),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const caption = `Runtime · most severe of ${CORE_STAGES.length} Environments`;

    await expectCardText(canvasElement, [caption]);
    await expect(segment(canvas, "runtime").getByRole("link")).toHaveAccessibleName(
      `${caption}: Critical ${HIGH_VOLUME_COUNTS.Critical}, 1 secret, security findings of test-go-app in demo / ${CORE_MOST_SEVERE_STAGE}`
    );
  },
};

/** The card of a 1146 and of a 1280 px window, and whether the Runtime chips of the tenfold volume wrap in it. */
const NARROW_CARDS = [
  { width: 842, wrapped: false },
  { width: 976, wrapped: true },
] as const;

/**
 * Runtime figures one digit longer than the core volume's, in the card of a 1146 and of a 1280 px window: at 976 px
 * the two chips need more room than the segment has, and the secrets chip goes under the verdict, inside the segment.
 */
export const CoreVolumeTenfoldSynthetic: Story = {
  ...seededStory(syntheticCoreVolumeTenfold),
  render: (args) => (
    <div className="flex flex-col gap-4">
      {NARROW_CARDS.map(({ width }) => (
        <div key={width} style={{ width }} data-testid={`card-at-${width}`}>
          <SecurityOverviewCard {...args} />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = `Runtime · most severe of ${CORE_STAGES.length} Environments: Critical ${HIGH_VOLUME_COUNTS.Critical * 10}, 10 secrets, security findings of test-go-app in demo / ${CORE_MOST_SEVERE_STAGE}`;

    // The widths are those of the bundled Roboto: its medium face, of the chips and the heading, loads after the render.
    await document.fonts.load("500 12px Roboto");
    for (const { width, wrapped } of NARROW_CARDS) {
      const card = within(canvas.getByTestId(`card-at-${width}`));
      await expect(Math.round(card.getByTestId("codebase-security-card").getBoundingClientRect().width)).toBe(width);
      for (const level of DEFECTDOJO_LEVELS) {
        const part = card.getByTestId(`security-card-${level}`);
        for (const chip of part.querySelectorAll("a > *, [role=img] > *")) {
          await expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(
            part.getBoundingClientRect().right + 0.5
          );
        }
      }
      const [verdict, secrets] = within(card.getByTestId("security-card-runtime")).getByRole("link", { name }).children;
      await expect(secrets.getBoundingClientRect().top >= verdict.getBoundingClientRect().bottom).toBe(wrapped);
    }
  },
};

/** A state of the whole card: the heading and one chip named after the card's link; focus opens its sentence. */
async function expectWholeState(canvas: Scope, chip: string, sentence: string): Promise<HTMLElement> {
  const status = await canvas.findByRole("img", { name: `Security findings of test-go-app: ${chip}` });
  await expect(canvas.getByText("Security findings")).toBeVisible();
  await expectLinks(canvas, [CARD_LINK]);
  await expectTooltipOnFocus(status, [sentence]);
  return status;
}

export const NotConfigured: Story = {
  ...seededStory(recordedOutage("notConfigured", "test-go-app")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectWholeState(canvas, "Not connected", "DefectDojo is not connected.");
    await expect(canvas.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  },
};

/** Every call of the Unreachable story fails: in Storybook no server answers. */
const unreachableCall = fn();

export const Unreachable: Story = {
  decorators: [
    withFailingTrpc("No server in Storybook", unreachableCall),
    withAppProviders({
      seedQueryCache: seedSecurityLine(recordedOutage("unreachable", "test-go-app")),
      contentWrapper: WithLocation,
    }),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectWholeState(canvas, "Unreachable", "DefectDojo is unreachable.");
    await expect(canvasElement).not.toHaveTextContent(/https?:|token/i);

    const retry = canvas.getByRole("button", { name: "Retry" });
    await waitFor(() => expect(retry).toBeEnabled());
    const location = canvas.getByRole("status", { name: "Location" });
    const url = location.textContent ?? "";
    const before = unreachableCall.mock.calls.length;
    await userEvent.click(retry);
    await waitFor(() => expect(unreachableCall).toHaveBeenCalledTimes(before + 1));
    await expect(location.textContent).toBe(url);
  },
};

/** The procedure fails, here with a 403 of Kubernetes: the chip's tooltip carries the server's message. */
export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectWholeState(canvas, "Failed to load", FORBIDDEN_MESSAGE);
    await waitFor(() => expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled());
    await expect(canvasElement).not.toHaveTextContent(FORBIDDEN_MESSAGE);
  },
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), withAppProviders()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("status", { name: "Loading security status" })).toBeInTheDocument();
    await expect(canvas.getAllByRole("status")).toHaveLength(1);
    await expect(canvasElement.querySelectorAll(".animate-pulse")).toHaveLength(DEFECTDOJO_LEVELS.length);
    await expect(canvas.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    await expectLinks(canvas, [CARD_LINK]);
  },
};
